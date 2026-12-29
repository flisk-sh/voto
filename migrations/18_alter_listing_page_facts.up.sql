-- voto D1 catalog: 18_alter_listing_page_facts (a picture of the product and a short description, for its page and its launch card)
ALTER TABLE listing ADD COLUMN picture_url TEXT;
ALTER TABLE listing ADD COLUMN description TEXT;
