module.exports = ({ client: c }) => `
<mvc:View xmlns:mvc="sap.ui.core.mvc" xmlns="sap.m" displayBlock="true" height="100%">
  <Shell><Page title="cap2UI5 - Books">
    <SearchField value="${c._bind("search")}" search="${c._event("SEARCH")}" placeholder="Search by title"/>
    <Table items="${c._bind("books")}" noDataText="Search to load books">
      <columns><Column><Text text="Title"/></Column><Column><Text text="Author"/></Column>
        <Column><Text text="Price"/></Column></columns>
      <items><ColumnListItem><cells><Text text="{TITLE}"/><Text text="{AUTHOR}"/>
        <ObjectNumber number="{PRICE}"/></cells></ColumnListItem></items>
    </Table>
    <Toolbar>
      <Button text="Previous" enabled="${c._bind("previous")}" press="${c._event("PREVIOUS")}"/>
      <Text text="${c._bind("hits")} hits"/>
      <Button text="Next" enabled="${c._bind("more")}" press="${c._event("NEXT")}"/>
      <ToolbarSpacer/><Button text="Add" press="${c._event("ADD")}"/>
    </Toolbar>
  </Page></Shell>
</mvc:View>`;
