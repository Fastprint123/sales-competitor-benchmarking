# Fastprint Sales Competitor Benchmarking — React + TypeScript

A React + TypeScript + Vite migration preview based on `Sales_Competitor_Benchmarking_Fastprint_v2.html`.

## What is included
- Recreated navigation: Dashboard, Master Kompetitor, Tambah Observasi, Data Observasi, Analisis Harga, Gap Analysis, Import / Export.
- Preserved all 76 master marketplace listings and 20 catalog products embedded in HTML v2.
- Editable observation form, multiple product categories and marketplaces, price rows, list/edit/delete, JSON backup import/export, CSV export.
- Responsive Fastprint-inspired dashboard styling.
- Supabase client placeholder using environment variables.

## Important status
This is a migration preview, **not yet connected to Supabase**. Observations are currently saved in this browser's `localStorage` under `fastprint_scb_react_v1`. The existing v2 key `fastprint_scb_v2` is not modified. The legacy backup JSON must be inspected and mapped before importing it into the new data model.

The Supabase table and column mapping must be verified against the actual project schema before enabling writes. Do not put a Supabase `service_role` key in a frontend environment variable. Use only the publishable/anon key after Row Level Security policies are reviewed.

## Run locally
1. Install Node.js LTS.
2. Extract this folder.
3. Open a terminal in the folder and run `npm install`.
4. Run `npm run dev`.
5. Open the local URL printed by Vite.

## Supabase environment
Copy `.env.example` to `.env.local` and fill `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` only after the database schema and policies have been verified. The client placeholder is present, but data access functions are intentionally not enabled yet.

## Safe migration plan
1. Review backup JSON from the legacy v2 app.
2. Verify actual Supabase table columns and RLS policies.
3. Map one legacy observation and nested price entries to `observations` and `observation_prices`.
4. Test insert/update/delete and multi-branch visibility in a non-production branch.
5. Only after acceptance, prepare deployment on `feature/supabase-sync`.

## Master Data Cabang & Sales (Supabase Realtime)
Jalankan file `supabase/schema.sql` di **Supabase Dashboard → SQL Editor** untuk meng-upgrade tabel existing Anda secara aman:
- `public.branches` (menambahkan kolom `is_active` & `is_default`, melindungi 8 cabang bawaan dari penghapusan, dan mencegah duplikasi)
- `public.sales_observers` (membuka izin `GRANT`/RLS agar daftar sales/observer tersinkronisasi untuk semua pengguna)

Kedua tabel juga otomatis ditambahkan ke publikasi **Supabase Realtime** tanpa menghapus atau mengubah data lama maupun tabel observasi Anda.

