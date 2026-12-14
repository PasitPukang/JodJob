-- audit_logs เพิ่มได้อย่างเดียว: กัน UPDATE และ DELETE ทุกแถวที่ระดับฐานข้อมูล
-- (TRUNCATE ใน db:seed ไม่ติด trigger นี้เพราะเป็น trigger รายแถว)
CREATE OR REPLACE FUNCTION audit_logs_block_modify() RETURNS trigger AS $$
BEGIN
	RAISE EXCEPTION 'audit_logs is append-only';
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER audit_logs_no_update_delete
	BEFORE UPDATE OR DELETE ON "audit_logs"
	FOR EACH ROW EXECUTE FUNCTION audit_logs_block_modify();
