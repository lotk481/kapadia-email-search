export const HISTORY_SHIM = `/* Matter Mail fix: Office.js sets history.pushState and history.replaceState to null, which crashes the Next.js router on the next search. Ignore null assignments so a real function stays installed. */
(function(){
  var proto=window.History&&window.History.prototype;
  function native(name){
    var fromProto=proto&&proto[name];
    if(typeof fromProto==="function") return fromProto;
    var current=history[name];
    return typeof current==="function"?current:function(){};
  }
  function guard(name){
    var current=native(name);
    try{
      Object.defineProperty(history,name,{
        configurable:true,
        enumerable:true,
        get:function(){return current;},
        set:function(value){if(typeof value==="function") current=value;}
      });
    }catch(e){
      if(typeof history[name]!=="function") history[name]=current;
    }
  }
  guard("pushState");
  guard("replaceState");
  window.__kapadiaNativeHistory={pushState:native("pushState"),replaceState:native("replaceState")};
})();`;
