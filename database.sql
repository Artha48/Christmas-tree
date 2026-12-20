-- Supabase setup for Christmas photo tree.
-- Run once in Supabase > SQL Editor. Enable Anonymous Sign-Ins under
-- Authentication > Providers before deploying the client.

create table if not exists public.tree_photos (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  slot_index integer not null check (slot_index between 0 and 87),
  file_name text not null,
  file_path text not null unique,
  mime_type text not null,
  created_at timestamptz not null default now(),
  constraint tree_photos_one_photo_per_slot unique (slot_index)
);

create index if not exists tree_photos_created_at_idx
  on public.tree_photos (created_at desc);

alter table public.tree_photos enable row level security;

grant select, insert, delete on public.tree_photos to authenticated;

create policy "Anyone signed in can view tree photos"
  on public.tree_photos for select
  to authenticated
  using (true);

create policy "Users can add photos to their own slots"
  on public.tree_photos for insert
  to authenticated
  with check (owner_id = (select auth.uid()));

create policy "Users can delete their own photos"
  on public.tree_photos for delete
  to authenticated
  using (owner_id = (select auth.uid()));

-- A public bucket lets all visitors see shared tree photos. Writes remain
-- protected by the owner's UUID in the first storage path segment.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'tree-photos',
  'tree-photos',
  true,
  12582912,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

grant select, insert, delete on storage.objects to authenticated;

grant select on storage.objects to anon;

create policy "Anyone can view tree photo objects"
  on storage.objects for select
  to public
  using (bucket_id = 'tree-photos');

create policy "Users can upload under their own folder"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'tree-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Users can delete from their own folder"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'tree-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
