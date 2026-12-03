-- Resultado del último envío de avisos de cada salida (para diagnosticar correos que no llegan).
ALTER TABLE trips ADD COLUMN alert_log TEXT;
-- Correos de prueba enviados desde la app (límite para evitar abuso).
CREATE TABLE IF NOT EXISTS test_emails (email TEXT NOT NULL, at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS test_emails_at_idx ON test_emails (at);
