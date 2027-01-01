-- Reset the supervisor account password to the documented default "supervisorpassword123".
UPDATE portal_users
SET password_hash = encode(digest('supervisorpassword123', 'sha256'), 'hex')
WHERE username = 'supervisor';
