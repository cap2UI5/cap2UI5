using my.bookshop as my from '../db/schema';

@requires: 'authenticated-user'
service CatalogService {
  @readonly entity Books as projection on my.Books;
  action addBook(title: String(111) not null) returns Books;
}
