USE `datacenter_access`;

-- Wachtwoord voor alle dummy-gebruikers: "password123"
-- (bcrypt hash met cost 10)
INSERT INTO `users` (`id`, `name`, `email`, `password`, `role`) VALUES
  (1, 'Admin User', 'admin@datacenter.local', '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'Superadmin'),
  (2, 'NOC Beheerder', 'noc@datacenter.local', '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'NOC admins'),
  (3, 'Security Guard', 'security@datacenter.local', '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'Security'),
  (4, 'Jan Peeters', 'jan@acme.local', '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'Clients'),
  (5, 'Sofie Vermeulen', 'sofie@globex.local', '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'Clients'),
  (6, 'Karel De Vries', 'karel@acme.local', '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'Badgeholders'),
  (7, 'Emma Janssens', 'emma@acme.local', '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'Badgeholders'),
  (8, 'Lucas Maes', 'lucas@globex.local', '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'Badgeholders');

INSERT INTO `companies` (`id`, `name`, `address`, `city`, `zip`) VALUES
  (1, 'Acme Cloud BV', 'Industrieweg 12', 'Antwerpen', '2000'),
  (2, 'Globex Hosting NV', 'Technologielaan 45', 'Gent', '9000');

INSERT INTO `clients` (`id`, `name`, `email`, `company_id`, `user_id`) VALUES
  (1, 'Jan Peeters', 'jan@acme.local', 1, 4),
  (2, 'Sofie Vermeulen', 'sofie@globex.local', 2, 5);

INSERT INTO `badgeholders` (`id`, `firstName`, `lastName`, `validUntil`, `client_id`, `user_id`) VALUES
  (1, 'Karel', 'De Vries', NULL, 1, 6),
  (2, 'Emma', 'Janssens', '2027-12-31 23:59:59', 1, 7),
  (3, 'Lucas', 'Maes', '2025-01-01 00:00:00', 2, 8);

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

INSERT INTO `badgeholder_serverroom` (`badgeholder_id`, `serverroom_id`) VALUES
  (1, 1),
  (1, 2),
  (2, 1),
  (3, 3);

INSERT INTO `access_logs` (`badgeholder_id`, `serverroom_id`, `granted`, `reason`, `scanned_at`) VALUES
  (1, 1, 1, 'valid', '2026-12-09 08:15:00'),
  (2, 1, 1, 'valid', '2026-12-09 09:30:00'),
  (2, 2, 0, 'no_serverroom_access', '2026-12-09 09:32:00'),
  (3, 3, 0, 'badge_expired_or_revoked', '2026-12-09 10:05:00');
