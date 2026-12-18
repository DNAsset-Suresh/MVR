-- InspireUp Migration 003: Admin Availability Controls & Audit Log Schema
-- Non-destructive, idempotent DDL for date-level manual availability overrides and audit tracking.

-- 1. Date-Level Manual Availability Blocks (preserves all existing bookings & booked speaking_slots)
CREATE TABLE IF NOT EXISTS availability_blocks (
  block_date DATE PRIMARY KEY,
  is_blocked BOOLEAN NOT NULL DEFAULT TRUE,
  reason TEXT,
  changed_by VARCHAR(255) NOT NULL,
  changed_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_availability_blocks_status ON availability_blocks (is_blocked, changed_at DESC);

-- 2. Admin Availability Change Audit Trail
CREATE TABLE IF NOT EXISTS availability_audit_logs (
  id SERIAL PRIMARY KEY,
  action_type VARCHAR(32) NOT NULL CHECK (action_type IN ('available', 'unavailable')),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  reason TEXT,
  changed_by VARCHAR(255) NOT NULL,
  changed_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  affected_bookings_count INTEGER NOT NULL DEFAULT 0,
  affected_booking_refs JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_availability_audit_changed_at ON availability_audit_logs (changed_at DESC);

