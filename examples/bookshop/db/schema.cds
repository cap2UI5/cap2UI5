namespace my.bookshop;

entity Books {
  key ID     : UUID;
      title  : String(111) not null;
      author : String(111);
      stock  : Integer;
      price  : Decimal(9, 2);
}
