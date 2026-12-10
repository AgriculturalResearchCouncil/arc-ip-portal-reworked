PRAGMA foreign_keys = ON;

CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  arcSubject TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  displayName TEXT NOT NULL,
  isActive INTEGER NOT NULL DEFAULT 1 CHECK (isActive IN (0, 1))
);

CREATE TABLE Roles (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE UserRoles (
  userId INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  roleId INTEGER NOT NULL REFERENCES Roles(id),
  assignedBy INTEGER REFERENCES users(id),
  PRIMARY KEY (userId, roleId)
);

CREATE TABLE disclosures (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'CLOSED'))
);

CREATE TABLE disclosure_inventors (
  id INTEGER PRIMARY KEY,
  disclosureId INTEGER NOT NULL REFERENCES disclosures(id) ON DELETE CASCADE,
  fullName TEXT NOT NULL,
  contribution REAL NOT NULL CHECK (contribution BETWEEN 0 AND 100),
  signatureData BLOB NOT NULL,
  signedAt TEXT NOT NULL
);

CREATE TABLE disclosure_external_parties (
  id INTEGER PRIMARY KEY,
  disclosureId INTEGER NOT NULL REFERENCES disclosures(id) ON DELETE CASCADE,
  contribution REAL NOT NULL CHECK (contribution BETWEEN 0 AND 100)
);

CREATE TRIGGER validate_disclosure_submission
BEFORE UPDATE OF status ON disclosures
WHEN NEW.status = 'SUBMITTED'
BEGIN
  SELECT CASE WHEN
    (SELECT COUNT(*) FROM disclosure_inventors WHERE disclosureId=NEW.id) = 0
    OR ROUND((SELECT COALESCE(SUM(contribution), 0) FROM disclosure_inventors WHERE disclosureId=NEW.id) +
             (SELECT COALESCE(SUM(contribution), 0) FROM disclosure_external_parties WHERE disclosureId=NEW.id), 2) <> 100
    OR EXISTS (SELECT 1 FROM disclosure_inventors
               WHERE disclosureId=NEW.id AND (signatureData IS NULL OR signedAt IS NULL))
  THEN RAISE(ABORT, 'Disclosure submission requires signed inventors totaling 100 percent')
  END;
END;

INSERT INTO Roles(name) VALUES
  ('USER'), ('MANAGER_IP'), ('IP_OFFICER'), ('SENIOR_MANAGER'), ('PATENT_ATTORNEY'), ('ADMIN');
