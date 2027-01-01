// @ts-check
(function(){
Array.prototype.forEach.call(document.querySelectorAll(".modal-host"),/** @param {Element} host */ function(host){
var dlg=host.querySelector("dialog"),form=host.querySelector(".modal-form"),input=/** @type {HTMLInputElement|null} */ (host.querySelector(".modal-input")),err=/** @type {HTMLElement|null} */ (host.querySelector(".modal-error")),res=host.querySelector(".modal-result"),ok=host.querySelector(".modal-confirm");
if(!dlg||!form||!input||!err||!res||!ok||typeof dlg.showModal!=="function")return;
// @ts-expect-error The guard checks err and input before clear can run.
function clear(){err.textContent="";err.hidden=true;input.removeAttribute("aria-invalid");}
function confirm(){
// @ts-expect-error The guard checks input before confirm can run.
var v=input.value.trim();
// @ts-expect-error The guard checks err and input before confirm can run.
if(!v){err.textContent=host.getAttribute("data-wlg-required")||"Enter a value to continue.";err.hidden=false;input.setAttribute("aria-invalid","true");input.focus({preventScroll:true});return;}
// @ts-expect-error The guard checks res before confirm can run.
res.textContent=(host.getAttribute("data-wlg-confirmed")||"Confirmed:")+" "+v;
// @ts-expect-error The guard checks dlg before confirm can run.
WLGDialog.close(dlg,"confirm");
}
// @ts-expect-error The guard checks input before the listener is registered.
dlg.addEventListener("wlg-dialog-open",function(){input.focus({preventScroll:true});});
// @ts-expect-error The guard checks dlg and input before the listener is registered.
dlg.addEventListener("close",function(){if(dlg.open)return;input.value="";clear();});
ok.addEventListener("click",confirm);
form.addEventListener("submit",function(e){e.preventDefault();confirm();});
input.addEventListener("keydown",function(e){if(e.key==="Enter"&&!e.isComposing){e.preventDefault();confirm();}});
});
})();
