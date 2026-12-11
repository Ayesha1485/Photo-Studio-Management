CREATE TABLE customer (
    customer_id  SERIAL PRIMARY KEY,
    name         VARCHAR(100) NOT NULL,
    email        VARCHAR(100) UNIQUE,
    number       VARCHAR(15)  NOT NULL
);

CREATE TABLE service (
    service_id   SERIAL PRIMARY KEY,
    name         VARCHAR(100) NOT NULL UNIQUE
);

CREATE TABLE department (
    department_id   SERIAL PRIMARY KEY,
    department_name VARCHAR(50) NOT NULL UNIQUE
);

CREATE TABLE staff (
    staff_id      SERIAL PRIMARY KEY,
    name          VARCHAR(100) NOT NULL,
    email         VARCHAR(100) UNIQUE,
    number        VARCHAR(15)  NOT NULL,
    staff_type    VARCHAR(10)  NOT NULL
                  CHECK (staff_type IN ('employee', 'contractor')),
    department_id INT NOT NULL
                  REFERENCES department(department_id) ON DELETE RESTRICT
);

CREATE TABLE equipment (
    equipment_id   SERIAL PRIMARY KEY,
    equipment_name VARCHAR(100) NOT NULL
);

CREATE TABLE sale (
    sale_id     SERIAL PRIMARY KEY,
    customer_id INT NOT NULL REFERENCES customer(customer_id) ON DELETE RESTRICT,
    service_id  INT NOT NULL REFERENCES service(service_id)   ON DELETE RESTRICT,
    sale_type   VARCHAR(10) NOT NULL
                CHECK (sale_type IN ('walk-in', 'booking')),
    sale_date   DATE NOT NULL DEFAULT CURRENT_DATE,
    price       NUMERIC(10,2) NOT NULL CHECK (price >= 0)
);

CREATE TABLE booking (
    sale_id     INT PRIMARY KEY REFERENCES sale(sale_id) ON DELETE CASCADE,
    outdoor     BOOLEAN NOT NULL DEFAULT FALSE,
    time_of_day VARCHAR(10) NOT NULL
                CHECK (time_of_day IN ('morning', 'afternoon', 'evening', 'night')),
    event_date  DATE NOT NULL,
    venue       VARCHAR(150) NOT NULL
);

CREATE TABLE picture (
    picture_id     SERIAL PRIMARY KEY,
    sale_id        INT NOT NULL REFERENCES sale(sale_id) ON DELETE CASCADE,
    image_location TEXT NOT NULL
);

CREATE TABLE sale_staff (
    sale_id  INT REFERENCES sale(sale_id)   ON DELETE CASCADE,
    staff_id INT REFERENCES staff(staff_id) ON DELETE RESTRICT,
    PRIMARY KEY (sale_id, staff_id)
);

CREATE TABLE sale_equipment (
    sale_id      INT REFERENCES sale(sale_id)           ON DELETE CASCADE,
    equipment_id INT REFERENCES equipment(equipment_id) ON DELETE RESTRICT,
    PRIMARY KEY (sale_id, equipment_id)
);

-- Trigger 1: a booking row is only allowed for a sale whose type is 'booking'
-- (business rule 2: a walk-in sale has no booking record)
CREATE OR REPLACE FUNCTION check_booking_sale_type()
RETURNS TRIGGER AS $$
BEGIN
    IF (SELECT sale_type FROM sale WHERE sale_id = NEW.sale_id) <> 'booking' THEN
        RAISE EXCEPTION 'Sale % is a walk-in, so it cannot have booking details', NEW.sale_id;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_booking_sale_type
BEFORE INSERT OR UPDATE ON booking
FOR EACH ROW EXECUTE FUNCTION check_booking_sale_type();


-- Trigger 2: the same staff member cannot be on two bookings
-- on the same date and time of day (business rule 9)
CREATE OR REPLACE FUNCTION check_staff_double_booking()
RETURNS TRIGGER AS $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM sale_staff ss
        JOIN booking b_other ON b_other.sale_id = ss.sale_id
        JOIN booking b_new   ON b_new.sale_id   = NEW.sale_id
        WHERE ss.staff_id = NEW.staff_id
          AND ss.sale_id <> NEW.sale_id
          AND b_other.event_date  = b_new.event_date
          AND b_other.time_of_day = b_new.time_of_day
    ) THEN
        RAISE EXCEPTION 'This staff member is already booked at that date and time';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_staff_double_booking
BEFORE INSERT OR UPDATE ON sale_staff
FOR EACH ROW EXECUTE FUNCTION check_staff_double_booking();


-- Trigger 3: the same equipment cannot be on two bookings
-- on the same date and time of day (business rule 9)
CREATE OR REPLACE FUNCTION check_equipment_double_booking()
RETURNS TRIGGER AS $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM sale_equipment se
        JOIN booking b_other ON b_other.sale_id = se.sale_id
        JOIN booking b_new   ON b_new.sale_id   = NEW.sale_id
        WHERE se.equipment_id = NEW.equipment_id
          AND se.sale_id <> NEW.sale_id
          AND b_other.event_date  = b_new.event_date
          AND b_other.time_of_day = b_new.time_of_day
    ) THEN
        RAISE EXCEPTION 'This equipment is already booked at that date and time';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_equipment_double_booking
BEFORE INSERT OR UPDATE ON sale_equipment
FOR EACH ROW EXECUTE FUNCTION check_equipment_double_booking();

-- Procedure 1: create a walk-in sale and give back its new id
-- Use: CALL create_walkin_sale(customer_id, service_id, price, NULL);
CREATE OR REPLACE PROCEDURE create_walkin_sale(
    p_customer_id INT,
    p_service_id  INT,
    p_price       NUMERIC,
    INOUT p_sale_id INT DEFAULT NULL
)
LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO sale (customer_id, service_id, sale_type, price)
    VALUES (p_customer_id, p_service_id, 'walk-in', p_price)
    RETURNING sale_id INTO p_sale_id;
END;
$$;

-- Procedure 2: create a booking sale (sale row + booking row together)
-- If either insert fails, neither is saved
-- Use: CALL create_booking_sale(customer_id, service_id, price,
--                               outdoor, time_of_day, event_date, venue, NULL);
CREATE OR REPLACE PROCEDURE create_booking_sale(
    p_customer_id INT,
    p_service_id  INT,
    p_price       NUMERIC,
    p_outdoor     BOOLEAN,
    p_time_of_day VARCHAR,
    p_event_date  DATE,
    p_venue       VARCHAR,
    INOUT p_sale_id INT DEFAULT NULL
)
LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO sale (customer_id, service_id, sale_type, price)
    VALUES (p_customer_id, p_service_id, 'booking', p_price)
    RETURNING sale_id INTO p_sale_id;

    INSERT INTO booking (sale_id, outdoor, time_of_day, event_date, venue)
    VALUES (p_sale_id, p_outdoor, p_time_of_day, p_event_date, p_venue);
END;
$$;

-- Procedure 3: assign a staff member to a sale
-- (trigger 2 stops it if they are already booked at that time)
CREATE OR REPLACE PROCEDURE assign_staff(p_sale_id INT, p_staff_id INT)
LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO sale_staff (sale_id, staff_id) VALUES (p_sale_id, p_staff_id);
END;
$$;

-- Procedure 4: assign equipment to a sale
-- (trigger 3 stops it if the equipment is already booked at that time)
CREATE OR REPLACE PROCEDURE assign_equipment(p_sale_id INT, p_equipment_id INT)
LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO sale_equipment (sale_id, equipment_id) VALUES (p_sale_id, p_equipment_id);
END;
$$;

-- Function: equipment that is free on a given date and time of day
-- Use: SELECT * FROM free_equipment('2026-12-12', 'evening');
CREATE OR REPLACE FUNCTION free_equipment(p_date DATE, p_time VARCHAR)
RETURNS TABLE (equipment_id INT, equipment_name VARCHAR) AS $$
    SELECT e.equipment_id, e.equipment_name
    FROM equipment e
    WHERE e.equipment_id NOT IN (
        SELECT se.equipment_id
        FROM sale_equipment se
        JOIN booking b ON b.sale_id = se.sale_id
        WHERE b.event_date = p_date AND b.time_of_day = p_time
    )
    ORDER BY e.equipment_id;
$$ LANGUAGE sql;


-- View 1: today's bookings with customer and service
CREATE OR REPLACE VIEW v_todays_bookings AS
SELECT s.sale_id, c.name AS customer_name, c.number AS customer_number,
       sv.name AS service, b.time_of_day, b.venue, b.outdoor, s.price
FROM sale s
JOIN booking  b  ON b.sale_id     = s.sale_id
JOIN customer c  ON c.customer_id = s.customer_id
JOIN service  sv ON sv.service_id = s.service_id
WHERE b.event_date = CURRENT_DATE;

-- View 2: every sale with customer and service details (for customer history)
-- Use: SELECT * FROM v_customer_sales WHERE customer_id = 1;
CREATE OR REPLACE VIEW v_customer_sales AS
SELECT c.customer_id, c.name AS customer_name, s.sale_id, s.sale_type,
       s.sale_date, sv.name AS service, s.price,
       b.event_date, b.time_of_day, b.venue
FROM customer c
JOIN sale    s  ON s.customer_id  = c.customer_id
JOIN service sv ON sv.service_id  = s.service_id
LEFT JOIN booking b ON b.sale_id  = s.sale_id;

-- View 3: all upcoming bookings with who and what is assigned
CREATE OR REPLACE VIEW v_upcoming_bookings AS
SELECT s.sale_id, b.event_date, b.time_of_day, c.name AS customer_name,
       sv.name AS service, b.venue,
       (SELECT STRING_AGG(st.name, ', ')
          FROM sale_staff ss JOIN staff st ON st.staff_id = ss.staff_id
          WHERE ss.sale_id = s.sale_id) AS staff_assigned,
       (SELECT STRING_AGG(e.equipment_name, ', ')
          FROM sale_equipment se JOIN equipment e ON e.equipment_id = se.equipment_id
          WHERE se.sale_id = s.sale_id) AS equipment_assigned
FROM sale s
JOIN booking  b  ON b.sale_id     = s.sale_id
JOIN customer c  ON c.customer_id = s.customer_id
JOIN service  sv ON sv.service_id = s.service_id
WHERE b.event_date >= CURRENT_DATE
ORDER BY b.event_date, b.time_of_day;

-- SAMPLE DATA

INSERT INTO customer (name, email, number) VALUES
('Sana Khan',     'sana.khan@gmail.com',   '03001234567'),
('Bilal Ahmed',   'bilal.ahmed@gmail.com', '03111234567'),
('Fatima Raza',   'fatima.raza@gmail.com', '03211234567'),
('Usman Tariq',   NULL,                    '03331234567'),
('Hira Siddiqui', 'hira.s@gmail.com',      '03451234567'),
('Ali Hassan',    NULL,                    '03021234567'),
('Mehwish Iqbal', 'mehwish.i@gmail.com', '03121234567'),
('Kamran Shah',   'kamran.shah@gmail.com', '03231234567');

INSERT INTO service (name) VALUES
('Wedding Photoshoot'),
('Birthday Photoshoot'),
('Graduation Photoshoot'),
('Portfolio Photoshoot'),
('Family Portrait'),
('Instant Portrait'),
('ID Photo'),
('Photo Printing'),
('Photo Restoration');

INSERT INTO department (department_name) VALUES
('Photography'),
('Videography'),
('Editing'),
('Front Desk');

INSERT INTO staff (name, email, number, staff_type, department_id) VALUES
('Naeem Akhtar',  'naeem.akhtar@gmail.com', '03007778899', 'employee',   1),
('Asad Mehmood',  'asad.mehmood@gmail.com', '03001112233', 'employee',   1),
('Zain Abbas',    'zain.abbas@gmail.com',   '03002223344', 'employee',   2),
('Rabia Noor',    'rabia.noor@gmail.com',   '03003334455', 'employee',   3),
('Imran Ali',     NULL,                     '03004445566', 'employee',   4),
('Faraz Qureshi', 'faraz.q@gmail.com',      '03005556677', 'contractor', 1),
('Danish Malik',  NULL,                     '03006667788', 'contractor', 2);

INSERT INTO equipment (equipment_name) VALUES
('Canon EOS R6 Camera'),
('Nikon D850 Camera'),
('Sony A7 III Camera'),
('DJI Mavic Drone'),
('Softbox Light Kit'),
('Ring Light'),
('Tripod'),
('Photo Printer');

-- Walk-in sales
CALL create_walkin_sale(4, 7, 500,  NULL);   -- 1: ID photo
CALL create_walkin_sale(6, 6, 800,  NULL);   -- 2: instant portrait
CALL create_walkin_sale(2, 8, 1200, NULL);   -- 3: photo printing
CALL create_walkin_sale(7, 9, 3000, NULL);   -- 4: photo restoration

-- Booking sales (sale + booking rows)
CALL create_booking_sale(1, 1, 150000, FALSE, 'evening',   CURRENT_DATE + 14, 'Marquee, Karsaz Road',   NULL); -- 5
CALL create_booking_sale(3, 2, 25000,  FALSE, 'evening',   CURRENT_DATE,      'Customer home, DHA',     NULL); -- 6
CALL create_booking_sale(5, 3, 15000,  TRUE,  'morning',   CURRENT_DATE + 7,  'IBA Main Campus',        NULL); -- 7
CALL create_booking_sale(8, 4, 20000,  FALSE, 'afternoon', CURRENT_DATE,      'Saba Studios, Maskan',   NULL); -- 8
CALL create_booking_sale(2, 5, 12000,  TRUE,  'morning',   CURRENT_DATE + 3,  'Bagh Ibn-e-Qasim',       NULL); -- 9
CALL create_booking_sale(1, 1, 180000, FALSE, 'night',     CURRENT_DATE + 15, 'Banquet, Shahrah-e-Faisal', NULL); -- 10

-- Staff on each sale
CALL assign_staff(1, 5);
CALL assign_staff(2, 5);
CALL assign_staff(3, 5);
CALL assign_staff(4, 4);
CALL assign_staff(5, 1);
CALL assign_staff(5, 3);
CALL assign_staff(5, 6);
CALL assign_staff(6, 2);
CALL assign_staff(7, 6);
CALL assign_staff(8, 1);
CALL assign_staff(9, 2);
CALL assign_staff(10, 1);
CALL assign_staff(10, 7);

-- Equipment on each sale
CALL assign_equipment(1, 6);
CALL assign_equipment(2, 6);
CALL assign_equipment(3, 8);
CALL assign_equipment(5, 1);
CALL assign_equipment(5, 4);
CALL assign_equipment(5, 5);
CALL assign_equipment(6, 2);
CALL assign_equipment(7, 3);
CALL assign_equipment(8, 1);
CALL assign_equipment(8, 5);
CALL assign_equipment(9, 2);
CALL assign_equipment(10, 1);

-- Picture links (saved on the studio computer)
INSERT INTO picture (sale_id, image_location) VALUES
(1, 'D:/Studios/2026/walkin/sale1_id_photo.jpg'),
(2, 'D:/Studios/2026/walkin/sale2_portrait.jpg'),
(4, 'D:/Studios/2026/restoration/sale4_before.jpg'),
(4, 'D:/Studios/2026/restoration/sale4_after.jpg');

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS staff_login (
    staff_id      INT PRIMARY KEY REFERENCES staff(staff_id) ON DELETE CASCADE,
    username      VARCHAR(50) NOT NULL UNIQUE,
    password_hash TEXT        NOT NULL
);

-- (staff_id, username, password). Edit the passwords here to whatever you want.
INSERT INTO staff_login (staff_id, username, password_hash) VALUES
(1, 'naeem',  crypt('naeem123',  gen_salt('bf'))),
(2, 'asad',   crypt('asad123',   gen_salt('bf'))),
(3, 'zain',   crypt('zain123',   gen_salt('bf'))),
(4, 'rabia',  crypt('rabia123',  gen_salt('bf'))),
(5, 'imran',  crypt('imran123',  gen_salt('bf'))),
(6, 'faraz',  crypt('faraz123',  gen_salt('bf'))),
(7, 'danish', crypt('danish123', gen_salt('bf')))
ON CONFLICT (staff_id) DO UPDATE
  SET username = EXCLUDED.username, password_hash = EXCLUDED.password_hash;

-- DEFAULT STAFF AND EQUIPMENT PER SERVICE.

CREATE TABLE IF NOT EXISTS service_default_staff (
    service_id INT REFERENCES service(service_id) ON DELETE CASCADE,
    staff_id   INT REFERENCES staff(staff_id)     ON DELETE CASCADE,
    PRIMARY KEY (service_id, staff_id)
);

CREATE TABLE IF NOT EXISTS service_default_equipment (
    service_id   INT REFERENCES service(service_id)     ON DELETE CASCADE,
    equipment_id INT REFERENCES equipment(equipment_id) ON DELETE CASCADE,
    PRIMARY KEY (service_id, equipment_id)
);

-- service ids: 1 Wedding, 2 Birthday, 3 Graduation, 4 Portfolio, 5 Family, 6 Instant Portrait,
--              7 ID Photo, 8 Photo Printing, 9 Photo Restoration
INSERT INTO service_default_staff (service_id, staff_id) VALUES
(1,1),(1,3),(2,2),(3,2),(4,1),(5,2),(6,5),(7,5),(8,5),(9,4)
ON CONFLICT DO NOTHING;

-- equipment ids: 1 Canon R6, 2 Nikon D850, 3 Sony A7 III, 4 DJI Drone, 5 Softbox, 6 Ring Light,
--                7 Tripod, 8 Photo Printer
INSERT INTO service_default_equipment (service_id, equipment_id) VALUES
(1,1),(1,4),(1,5),(2,2),(3,3),(3,7),(4,1),(4,5),(5,2),(5,5),(6,6),(7,6),(8,8)
ON CONFLICT DO NOTHING;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS admin_login (
    admin_id      SERIAL PRIMARY KEY,
    username      VARCHAR(50) NOT NULL UNIQUE,
    password_hash TEXT        NOT NULL
);

-- Choose the admin username and password here:
INSERT INTO admin_login (username, password_hash)
VALUES ('admin', crypt('admin123', gen_salt('bf')))
ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash;

ALTER TABLE sale ADD COLUMN IF NOT EXISTS status VARCHAR(10) NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'completed'));

-- 2. The sales history: all completed sales
CREATE OR REPLACE VIEW v_sales_history AS
SELECT s.sale_id, c.name AS customer_name, sv.name AS service, s.sale_type,
       COALESCE(b.event_date, s.sale_date) AS job_date, s.price
FROM sale s
JOIN customer c  ON c.customer_id = s.customer_id
JOIN service  sv ON sv.service_id = s.service_id
LEFT JOIN booking b ON b.sale_id  = s.sale_id
WHERE s.status = 'completed'
ORDER BY job_date DESC, s.sale_id DESC;

-- 3. Mark as completed every active sale whose date has passed
--    (a booking's event date, or a walk-in's sale date).  Use: CALL complete_past_sales();
CREATE OR REPLACE PROCEDURE complete_past_sales()
LANGUAGE plpgsql AS $$
BEGIN
    UPDATE sale s SET status = 'completed'
    WHERE s.status = 'active'
      AND COALESCE((SELECT b.event_date FROM booking b WHERE b.sale_id = s.sale_id), s.sale_date) < CURRENT_DATE;
END;
$$;

-- 4. It also runs by itself whenever a sale is created or its details are edited
CREATE OR REPLACE FUNCTION auto_complete_past_sales()
RETURNS TRIGGER AS $$
BEGIN
    CALL complete_past_sales();
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_auto_complete ON sale;
CREATE TRIGGER trg_auto_complete
AFTER INSERT OR UPDATE OF customer_id, service_id, price ON sale
FOR EACH STATEMENT EXECUTE FUNCTION auto_complete_past_sales();
