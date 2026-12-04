-- Perceptual fingerprint (64-bit difference hash, 16 hex chars) so edited copies of an old photo
-- (re-saved, resized, lightly cropped, screenshotted) are caught, not just byte-identical files.
alter table public.pi_proofs add column if not exists phash text not null default '';
create index if not exists pi_proofs_phash_idx on public.pi_proofs (phash) where phash <> '';
