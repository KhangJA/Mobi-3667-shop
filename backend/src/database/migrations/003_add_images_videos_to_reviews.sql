-- Migration: 003_add_images_videos_to_reviews.sql
ALTER TABLE reviews 
ADD COLUMN IF NOT EXISTS images JSONB DEFAULT '[]'::jsonb,
ADD COLUMN IF NOT EXISTS videos JSONB DEFAULT '[]'::jsonb;
