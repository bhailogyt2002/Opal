-- Reset the admin account password to the documented default "adminpassword123".
-- The stored hash had drifted from the seed value, making login impossible.
UPDATE portal_users
SET password_hash = encode(digest('adminpassword123', 'sha256'), 'hex')
WHERE username = 'admin';
