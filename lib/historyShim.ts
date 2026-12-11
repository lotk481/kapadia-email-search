export const HISTORY_SHIM = `/* Matter Mail fix 2026-12-11: Office.js sets history.pushState/replaceState to null, which crashes the Next.js router on search. Keep the last working functions and restore them if overwritten. */
(function(){var H=window.History&&History.prototype;var sp=(H&&typeof H.pushState==="function")?H.pushState:history.pushState;var sr=(H&&typeof H.replaceState==="function")?H.replaceState:history.replaceState;
function keep(){try{if(typeof history.pushState==="function"){sp=history.pushState;}else if(typeof sp==="function"){history.pushState=sp;}if(typeof history.replaceState==="function"){sr=history.replaceState;}else if(typeof sr==="function"){history.replaceState=sr;}}catch(e){}}
keep();setInterval(keep,50);
["submit","click","keydown","pointerdown","popstate","hashchange"].forEach(function(ev){window.addEventListener(ev,keep,true);});
})();`;
