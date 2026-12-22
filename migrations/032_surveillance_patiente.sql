-- 22/12/2026, demande de Hugo : trop d'alertes « hors ligne » suivies de « de nouveau en ligne » 10 minutes après.
-- Début de la série d'échecs en cours : l'alerte ne part qu'après plusieurs échecs de suite ET un délai minimum.
ALTER TABLE site_monitoring ADD COLUMN failing_since DATETIME(3) NULL AFTER failures;
