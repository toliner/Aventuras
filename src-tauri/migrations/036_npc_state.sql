-- Migration 036: Per-NPC inner state persistence
-- Stores each NPC's goal, emotion, plan, trigger, and update timestamp as JSON.

ALTER TABLE characters ADD COLUMN npc_state TEXT DEFAULT NULL;
