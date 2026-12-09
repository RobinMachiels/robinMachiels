USE `datacenter_access`;

INSERT INTO `companies` (`id`, `name`, `address`, `city`, `zip`) VALUES
  (1, 'Acme Cloud BV', 'Industrieweg 12', 'Antwerpen', '2000'),
  (2, 'Globex Hosting NV', 'Technologielaan 45', 'Gent', '9000');

-- Wachtwoord voor alle dummy-gebruikers: "password123"
-- (bcrypt hash met cost 10)
INSERT INTO `users` (`id`, `name`, `email`, `password`, `role`, `company_id`) VALUES
  (1, 'Admin User', 'admin@datacenter.local', '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'NOC admins', NULL),
  (2, 'NOC Beheerder', 'noc@datacenter.local', '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'NOC admins', NULL),
  (3, 'Security Guard', 'security@datacenter.local', '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'Security', NULL),
  (4, 'Jan Peeters', 'jan@acme.local', '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'Clients', 1),
  (5, 'Sofie Vermeulen', 'sofie@globex.local', '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'Clients', 2),
  (6, 'Karel De Vries', 'karel@acme.local', '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'Badgeholders', 1),
  (7, 'Emma Janssens', 'emma@acme.local', '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'Badgeholders', 1),
  (8, 'Lucas Maes', 'lucas@globex.local', '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'Badgeholders', 2);

INSERT INTO `badges` (`id`, `firstName`, `lastname`, `validUntil`, `user_id`) VALUES
  (1, 'Karel', 'De Vries', NULL, 6),
  (2, 'Emma', 'Janssens', '2027-12-31 23:59:59', 7),
  (3, 'Lucas', 'Maes', '2025-01-01 00:00:00', 8);

INSERT INTO `datacenters` (`id`, `name`, `address`, `city`, `zip`) VALUES
  (1, 'DC-Brussels-01', 'Datacenterstraat 1', 'Brussel', '1000'),
  (2, 'DC-Antwerp-01', 'Havenlaan 88', 'Antwerpen', '2030');

INSERT INTO `halls` (`id`, `datacenter_id`, `label`) VALUES
  (1, 1, 'Hall A'),
  (2, 1, 'Hall B'),
  (3, 2, 'Hall 1');

INSERT INTO `serverrooms` (`id`, `label`, `hall_id`, `company_id`) VALUES
  (1, 101, 1, 1),
  (2, 102, 1, 1),
  (3, 201, 3, 2);

INSERT INTO `badge_serverroom_access` (`badge_id`, `serverroom_id`) VALUES
  (1, 1),
  (1, 2),
  (2, 1),
  (3, 3);
