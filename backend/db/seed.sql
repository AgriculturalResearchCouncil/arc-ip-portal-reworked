MERGE dbo.Roles AS target
USING (VALUES ('USER'),('MANAGER_IP'),('SENIOR_MANAGER'),('PATENT_ATTORNEY'),('ADMIN'),('SUPER_ADMIN')) AS source(name)
ON target.name=source.name
WHEN NOT MATCHED THEN INSERT(name) VALUES(source.name);
GO

MERGE dbo.ProtectionMechanisms AS target
USING (VALUES
  ('PATENT','Patent','Protection for inventions and technical processes'),
  ('PBR','Plant Breeders Rights','Protection for new plant varieties'),
  ('TRADEMARK','Trademark','Protection for distinctive names and marks'),
  ('COPYRIGHT','Copyright','Protection for original literary and artistic works'),
  ('REGISTERED_DESIGN','Registered Design','Protection for the visual design of products')
) AS source(code,name,description)
ON target.code=source.code
WHEN MATCHED THEN UPDATE SET name=source.name,description=source.description
WHEN NOT MATCHED THEN INSERT(code,name,description) VALUES(source.code,source.name,source.description);
GO

UPDATE dbo.ProtectionMechanisms SET isActive=0 WHERE code='TRADE_SECRET';
GO

MERGE dbo.Campuses AS target
USING (VALUES
  ('ARC-AP','Animal Production','Gauteng'),
  ('ARC-IAE','Institute for Agricultural Engineering','Gauteng'),
  ('ARC-IH','Infruitec-Nietvoorbij','Western Cape'),
  ('ARC-IGC','Grain Crops','North West'),
  ('ARC-ISP','Industrial Crops','KwaZulu-Natal'),
  ('ARC-ISG','Small Grain','Free State'),
  ('ARC-ITSC','Tropical and Subtropical Crops','Mpumalanga'),
  ('ARC-IVOP','Vegetable and Ornamental Plants','Gauteng'),
  ('ARC-OVR','Onderstepoort Veterinary Research','Gauteng'),
  ('ARC-PHP','Plant Health and Protection','Gauteng'),
  ('ARC-BTP','ARC Biotechnology Platform','Gauteng'),
  ('ARC-VIMP','ARC Vegetable, Industrial and Medicinal Plants','Gauteng'),
  ('ARC-IC','ARC Industrial Crops','KwaZulu-Natal'),
  ('ARC-NRE-SCW','Natural Resources and Engineering - Soil, Climate and Water','Gauteng'),
  ('ARC-NRE-AE','Natural Resources and Engineering - Agricultural Engineering','Gauteng'),
  ('ARC-CO','ARC Central Office','Gauteng')
) AS source(code,name,province)
ON target.code=source.code
WHEN MATCHED THEN UPDATE SET name=source.name,province=source.province
WHEN NOT MATCHED THEN INSERT(code,name,province) VALUES(source.code,source.name,source.province);
GO

MERGE dbo.countries AS target
USING (VALUES
  ('US','United States'),('CA','Canada'),('MX','Mexico'),('BR','Brazil'),('AR','Argentina'),
  ('GB','United Kingdom'),('IE','Ireland'),('FR','France'),('DE','Germany'),('ES','Spain'),
  ('IT','Italy'),('NL','Netherlands'),('BE','Belgium'),('CH','Switzerland'),('SE','Sweden'),
  ('NO','Norway'),('DK','Denmark'),('FI','Finland'),('PL','Poland'),('PT','Portugal'),
  ('AU','Australia'),('NZ','New Zealand'),('JP','Japan'),('CN','China'),('KR','South Korea'),
  ('IN','India'),('SG','Singapore'),('ZA','South Africa'),('NG','Nigeria'),('KE','Kenya'),
  ('EG','Egypt'),('AE','United Arab Emirates'),('IL','Israel'),('TR','Türkiye'),('RU','Russia')
) AS source(code,name)
ON target.code=source.code
WHEN MATCHED THEN UPDATE SET name=source.name
WHEN NOT MATCHED THEN INSERT(code,name) VALUES(source.code,source.name);
GO

MERGE dbo.Jurisdictions AS target
USING (VALUES
  ('ZA','South Africa','ZA'),
  ('US','United States','US'),
  ('EP','European Patent Convention',NULL),
  ('PCT','Patent Cooperation Treaty',NULL),
  ('ARIPO','African Regional Intellectual Property Organization',NULL),
  ('OAPI','African Intellectual Property Organization',NULL)
) AS source(code,name,countryCode)
ON target.code=source.code
WHEN MATCHED THEN UPDATE SET name=source.name,countryId=(SELECT TOP 1 id FROM dbo.countries WHERE code=source.countryCode)
WHEN NOT MATCHED THEN INSERT(code,name,countryId)
  VALUES(source.code,source.name,(SELECT TOP 1 id FROM dbo.countries WHERE code=source.countryCode));
GO
