-- Bank alert emails join SMS, statements and manual entry as a source.
-- Adding an enum value is non-breaking; nothing in this migration uses it.
ALTER TYPE "SourceKind" ADD VALUE IF NOT EXISTS 'email';
