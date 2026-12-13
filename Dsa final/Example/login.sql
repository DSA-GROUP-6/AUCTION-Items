CREATE TABLE Users (

    user_id  INT AUTO_INCREMENT PRIMARY KEY,
    username  VARCHAR(50) NOT NULL UNIQUE,
    emil   VARCHAR (100) NOT NULL UNIQUE,
    password_hash  VARCHAR(255) NOT NULL, -- HASH(bcrypt) huwag plain text
    create_at   TIMESTAP DEFAULT CURRENT_TIMESTAMP
);