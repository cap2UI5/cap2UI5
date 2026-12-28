// The iframe's import map supplies just the four operations in hello.js.
// A CAP project resolves the unchanged import to the real server package.
export function defineApp(name, Counter) {
  sap.ui.require(["sap/ui/core/mvc/XMLView","sap/ui/core/mvc/Controller","sap/ui/model/json/JSONModel"],
    async (XMLView,Controller,JSONModel)=>{
      const state=new Counter();
      const model=new JSONModel({name:state.name,greeting:state.greeting});
      const controller=new Controller();
      let xml;
      const run=event=>state.main({
        check_on_navigated:()=>!event,
        check_on_event:id=>id===event,
        _bind:key=>"{/"+key+"}",
        _event:key=>"."+key.toLowerCase(),
        view_display:value=>{xml=value}
      });
      controller.greet=()=>{state.name=model.getProperty("/name");run("GREET");model.setProperty("/greeting",state.greeting)};
      run();
      const view=await XMLView.create({definition:xml,controller});
      view.setModel(model);
      document.getElementById("loading").hidden=true;
      view.placeAt("app");
    });
}
