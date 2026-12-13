const header = document.querySelector("main");

window.addEventListener("scroll", function(){
    header.classList.toggle("sticky", this.window.scroll > 0 );
})