CREATE TABLE IF NOT EXISTS inventories (
    id UUID PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    photo_path VARCHAR(255)
);