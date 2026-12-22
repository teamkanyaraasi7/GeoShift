if (location.port === "8140") {
  document
    .querySelector('.siteEnd a[href="#faq"]')
    .insertAdjacentHTML("afterend", '<a href="/about">About GeoShift</a>');
  document.addEventListener(
    "click",
    (event) => {
      const target = event.target.closest("#explore,#launch,#about");
      if (
        !target ||
        (target.id === "launch" && document.querySelector("main.focus"))
      )
        return;
      event.stopImmediatePropagation();
      location.assign(
        { explore: "/dashboard", launch: "/explorer", about: "/how-it-works" }[
          target.id
        ],
      );
    },
    true,
  );
}
