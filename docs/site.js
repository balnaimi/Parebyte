(function () {
  "use strict";

  var STORAGE_KEY = "parebyte.locale";
  var DEFAULT_LOCALE = "en";
  var SUPPORTED = ["en", "ar"];
  var locales = null;
  var currentLocale = DEFAULT_LOCALE;

  function getValue(tree, path) {
    return path.split(".").reduce(function (value, segment) {
      if (value && typeof value === "object") return value[segment];
      return undefined;
    }, tree);
  }

  function message(locale, key) {
    var own = getValue(locale.messages, key);
    if (typeof own === "string") return own;
    var fallback = locales && locales.en ? getValue(locales.en.messages, key) : undefined;
    return typeof fallback === "string" ? fallback : "";
  }

  function readStoredLocale() {
    try {
      return window.localStorage.getItem(STORAGE_KEY);
    } catch (error) {
      return null;
    }
  }

  function storeLocale(code) {
    try {
      window.localStorage.setItem(STORAGE_KEY, code);
    } catch (error) {
      // Storage can be unavailable in private or restricted contexts.
    }
  }

  function applyLocale(code, persist) {
    var locale = locales && locales[code];
    if (!locale) return;

    currentLocale = code;
    document.documentElement.lang = locale.meta.code;
    document.documentElement.dir = locale.meta.direction;
    document.title = locale.meta.title;

    var description = document.getElementById("meta-description");
    if (description) description.setAttribute("content", locale.meta.description);

    document.querySelectorAll("[data-i18n]").forEach(function (element) {
      var value = message(locale, element.getAttribute("data-i18n"));
      if (value) element.textContent = value;
    });

    document.querySelectorAll("[data-i18n-alt]").forEach(function (element) {
      var value = message(locale, element.getAttribute("data-i18n-alt"));
      if (value) element.setAttribute("alt", value);
    });

    document.querySelectorAll("[data-i18n-aria]").forEach(function (element) {
      var value = message(locale, element.getAttribute("data-i18n-aria"));
      if (value) element.setAttribute("aria-label", value);
    });

    document.querySelectorAll("[data-i18n-title]").forEach(function (element) {
      var value = message(locale, element.getAttribute("data-i18n-title"));
      if (value) element.setAttribute("title", value);
    });

    var targetCode = code === "en" ? "ar" : "en";
    var target = locales[targetCode];
    var button = document.getElementById("language-toggle");
    var label = document.getElementById("language-toggle-label");
    if (button && label && target) {
      label.textContent = target.meta.name;
      label.lang = target.meta.code;
      label.dir = target.meta.direction;
      button.setAttribute("aria-label", message(locale, "language.switch"));
      button.setAttribute("title", message(locale, "language.switch"));
    }

    if (persist) storeLocale(code);
  }

  function loadLocale(code) {
    return fetch(new URL("./locales/" + code + ".json", document.baseURI)).then(function (response) {
      if (!response.ok) throw new Error("Locale " + code + " returned HTTP " + response.status);
      return response.json();
    });
  }

  function init() {
    Promise.all([loadLocale("en"), loadLocale("ar")])
      .then(function (bundles) {
        locales = { en: bundles[0], ar: bundles[1] };
        var stored = readStoredLocale();
        currentLocale = SUPPORTED.indexOf(stored) >= 0 ? stored : DEFAULT_LOCALE;
        applyLocale(currentLocale, false);

        var button = document.getElementById("language-toggle");
        if (button) {
          button.addEventListener("click", function () {
            applyLocale(currentLocale === "en" ? "ar" : "en", true);
          });
        }
      })
      .catch(function (error) {
        console.error("Parebyte site: could not load locale files.", error);
      });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
