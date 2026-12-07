-- Dodaje kategorie powiadomień: płatność, lista oczekujących, ostrzeżenie, wiadomość, zmiana od salonu
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'PAYMENT';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'WAITLIST';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'WARNING';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'MESSAGE';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'SCHEDULE_CHANGE';
