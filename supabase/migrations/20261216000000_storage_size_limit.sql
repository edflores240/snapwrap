-- Cap the size of any single file in the booth-photos bucket (guest photos, booth photos, stickers, frames).
-- The guest camera already shrinks photos on the phone (about 1 to 2 MB), so this only stops a hand-made
-- request from filling the bucket with huge files. 25 MB leaves plenty of room for booth GIFs and videos.
-- Not applied automatically: run it yourself when you are ready.
update storage.buckets
set file_size_limit = 26214400
where id = 'booth-photos';
