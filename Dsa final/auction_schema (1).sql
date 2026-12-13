-- Auction App Database Schema (MySQL / MariaDB)
-- Para sa: Login, Profile, Home (live auction, items, winners), Bidding

CREATE TABLE users (
    user_id        INT AUTO_INCREMENT PRIMARY KEY,
    username       VARCHAR(50)  NOT NULL UNIQUE,
    email          VARCHAR(100) NOT NULL UNIQUE,
    password_hash  VARCHAR(255) NOT NULL,  -- HASHED (bcrypt), huwag plain text!
    created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Profile account (personal information)
CREATE TABLE profiles (
    profile_id     INT AUTO_INCREMENT PRIMARY KEY,
    user_id        INT NOT NULL UNIQUE,
    full_name      VARCHAR(100),
    phone          VARCHAR(20),
    address        VARCHAR(255),
    avatar_url     VARCHAR(255),
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

-- Posting items
CREATE TABLE items (
    item_id        INT AUTO_INCREMENT PRIMARY KEY,
    seller_id      INT NOT NULL,
    title          VARCHAR(150) NOT NULL,
    description    TEXT,
    image_url      VARCHAR(255),
    starting_price DECIMAL(10,2) NOT NULL,
    created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (seller_id) REFERENCES users(user_id)
);

-- Live auctions
CREATE TABLE auctions (
    auction_id     INT AUTO_INCREMENT PRIMARY KEY,
    item_id        INT NOT NULL,
    start_time     DATETIME NOT NULL,
    end_time       DATETIME NOT NULL,
    current_price  DECIMAL(10,2) NOT NULL,
    status         ENUM('live','ended','cancelled') DEFAULT 'live',
    FOREIGN KEY (item_id) REFERENCES items(item_id)
);

-- Auction bidding
CREATE TABLE bids (
    bid_id         INT AUTO_INCREMENT PRIMARY KEY,
    auction_id     INT NOT NULL,
    bidder_id      INT NOT NULL,
    amount         DECIMAL(10,2) NOT NULL,
    bid_time       TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (auction_id) REFERENCES auctions(auction_id),
    FOREIGN KEY (bidder_id)  REFERENCES users(user_id)
);

-- Winner list
CREATE TABLE winners (
    winner_id      INT AUTO_INCREMENT PRIMARY KEY,
    auction_id     INT NOT NULL UNIQUE,
    user_id        INT NOT NULL,
    winning_bid    DECIMAL(10,2) NOT NULL,
    won_at         TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (auction_id) REFERENCES auctions(auction_id),
    FOREIGN KEY (user_id)    REFERENCES users(user_id)
);

-- Para sa Home page: live auctions
-- SELECT i.title, a.current_price, a.end_time
-- FROM auctions a JOIN items i ON a.item_id = i.item_id
-- WHERE a.status = 'live';

-- Para sa Home page: winner list
-- SELECT u.username, i.title, w.winning_bid
-- FROM winners w
-- JOIN users u    ON w.user_id = u.user_id
-- JOIN auctions a ON w.auction_id = a.auction_id
-- JOIN items i    ON a.item_id = i.item_id;
