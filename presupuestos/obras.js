// Presupuestos de obra: arma el PDF con el diseño blanco de Skin Leather (el que se aprobó para el
// presupuesto de equipamiento de oficinas). Es una funcion pura: recibe la libreria, las fuentes, la
// obra y los precios, y devuelve los bytes del PDF. Asi se prueba fuera del navegador con los mismos datos.
//
//   armarPresupuestoObra({ PDFLib, fontkit, regular, semi, obra, datos }) -> Promise<Uint8Array>
//
// obra:  { obra, cliente, contacto, condiciones_extra[], no_incluye, items[{titulo, especificacion,
//          medidas, cantidad, foto(base64 jpg)}] }
// datos: { numero, fecha, cliente, contacto, precios[i] (numero o null), desc, flete, iva, ant, val, plazo }
(function (raiz) {
  const C = { ink: "#1C1712", ink2: "#6B5A48", soft: "#9A8B7A", rule: "#DBD1C2", terra: "#C2602F" };
  const A4 = [595.28, 841.89];
  const M = 40;                       // margen
  const X = { n: M, img: M + 24, it: M + 106, q: 400, pr: 478, st: 555.28 };
  const ANCHO_IT = X.q - X.it - 34;

  const rgb = (PDFLib, hex) => {
    const n = parseInt(hex.slice(1), 16);
    return PDFLib.rgb((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255);
  };
  // Miles con punto, a mano: no todos los telefonos traen el formato es-AR.
  const plata = n => "$ " + String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const b64 = s => {
    if (typeof Buffer !== "undefined") return Uint8Array.from(Buffer.from(s, "base64"));
    return Uint8Array.from(atob(s), c => c.charCodeAt(0));
  };
  function envolver(t, font, size, ancho) {
    const out = [];
    String(t == null ? "" : t).split("\n").forEach(parr => {
      let linea = "";
      parr.split(/\s+/).filter(Boolean).forEach(p => {
        const prueba = linea ? linea + " " + p : p;
        if (font.widthOfTextAtSize(prueba, size) <= ancho || !linea) linea = prueba;
        else { out.push(linea); linea = p; }
      });
      out.push(linea);
    });
    return out;
  }
  const fechaCorta = d => `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
  function venceEn(dias) { const d = new Date(); d.setDate(d.getDate() + dias); return fechaCorta(d); }

  // Las cuentas, separadas del dibujo: las usa tambien la pantalla para el total en vivo.
  function calcular(obra, datos) {
    let sub = 0, faltan = 0;
    const filas = obra.items.map((it, i) => {
      const p = datos.precios[i];
      if (p == null) { faltan++; return null; }
      sub += p * it.cantidad;
      return p * it.cantidad;
    });
    const desc = datos.desc ? -sub * datos.desc / 100 : 0;
    const neto = sub + desc + (datos.flete || 0);
    const iva = datos.iva ? neto * datos.iva / 100 : 0;
    const total = neto + iva;
    const ant = datos.ant ? total * datos.ant / 100 : null;
    return { filas, sub, desc, neto, iva, total, ant, saldo: ant == null ? null : total - ant, faltan };
  }

  async function armarPresupuestoObra({ PDFLib, fontkit, regular, semi, obra, datos }) {
    const pdf = await PDFLib.PDFDocument.create();
    pdf.registerFontkit(fontkit);
    const R = await pdf.embedFont(regular);
    const S = await pdf.embedFont(semi);
    const col = h => rgb(PDFLib, h);
    const k = calcular(obra, datos);
    const fotos = await Promise.all(obra.items.map(it => it.foto ? pdf.embedJpg(b64(it.foto)) : null));

    let page, y;
    const T = (t, x, yy, size, font, color, align) => {
      t = String(t);
      const w = font.widthOfTextAtSize(t, size);
      const xx = align === "r" ? x - w : align === "c" ? x - w / 2 : x;
      page.drawText(t, { x: xx, y: yy, size, font, color: col(color) });
      return w;
    };
    const L = (x1, x2, yy, color, g) =>
      page.drawLine({ start: { x: x1, y: yy }, end: { x: x2, y: yy }, thickness: g || 0.6, color: col(color) });
    const marca = (x, yy, size) => {
      let w = T("skin", x, yy, size, S, C.ink);
      w += T(".", x + w, yy, size, S, C.terra);
      T("leather", x + w, yy, size, S, C.ink);
    };

    function cabeceraTabla() {
      T("Nº", X.n, y, 7, S, C.ink2);
      T("Ítem", X.it, y, 7, S, C.ink2);
      T("Cant.", X.q, y, 7, S, C.ink2, "r");
      T("Precio unit.", X.pr, y, 7, S, C.ink2, "r");
      T("Subtotal", X.st, y, 7, S, C.ink2, "r");
      L(M, A4[0] - M, y - 6, C.terra, 0.8);
      y -= 22;
    }
    function nuevaPagina(primera) {
      page = pdf.addPage(A4);
      y = A4[1] - M;
      if (primera) {
        marca(M, y - 22, 26);
        T("Mobiliario a medida, hecho en Córdoba", M, y - 40, 9, R, C.ink2);
        T("Dr. Silvestre Remonda 350, Córdoba  ·  WhatsApp +54 9 351 349 9576  ·  @skin.leather", M, y - 53, 7.5, R, C.soft);
        T("Presupuesto", A4[0] - M, y - 22, 22, R, C.terra, "r");
        [["Nº", datos.numero], ["Fecha", datos.fecha], ["Válido hasta", datos.val ? venceEn(datos.val) : "—"]]
          .forEach(([e, v], i) => {
            T(v, A4[0] - M, y - 38 - i * 12, 9, S, C.ink, "r");
            T(e, A4[0] - M - 74, y - 38 - i * 12, 7.5, R, C.soft, "r");
          });
        y -= 72;
        L(M, A4[0] - M, y, C.terra, 1.4);
        y -= 22;
        [["Cliente", datos.cliente], ["Contacto", datos.contacto], ["Obra", obra.obra]].forEach(([e, v]) => {
          T(e, M, y, 7.5, S, C.soft);
          T(v || "—", M + 70, y, 10, R, v ? C.ink : C.soft);
          L(M + 70, A4[0] - M, y - 5, C.rule);
          y -= 18;
        });
        y -= 16;
      } else {
        marca(M, y - 12, 12);
        T(`Presupuesto Nº ${datos.numero}`, A4[0] - M, y - 12, 8, R, C.ink2, "r");
        y -= 36;
      }
    }

    nuevaPagina(true);
    cabeceraTabla();
    const PIE = M + 32;

    obra.items.forEach((it, i) => {
      const titulo = envolver(it.titulo, S, 10.5, ANCHO_IT);
      const spec = envolver(it.especificacion, R, 7.8, ANCHO_IT);
      const med = envolver(it.medidas ? "Medidas: " + it.medidas.split("\n").join(" · ") : "", S, 7.8, ANCHO_IT).filter(Boolean);
      const alto = Math.max(60, titulo.length * 13 + med.length * 10.4 + 2 + spec.length * 10.4) + 14;
      if (y - alto < PIE) { nuevaPagina(false); cabeceraTabla(); }
      const top = y;
      T(String(i + 1).padStart(2, "0"), X.n, top - 2, 12, S, C.terra);
      const f = fotos[i];
      if (f) {
        const s = Math.min(74 / f.width, 56 / f.height);
        const w = f.width * s, h = f.height * s;
        page.drawImage(f, { x: X.img + (74 - w) / 2, y: top + 8 - h, width: w, height: h });
      }
      let ty = top;
      titulo.forEach(l => { T(l, X.it, ty, 10.5, S, C.ink); ty -= 13; });
      med.forEach(l => { T(l, X.it, ty, 7.8, S, C.ink2); ty -= 10.4; });
      if (med.length) ty -= 2;
      spec.forEach(l => { T(l, X.it, ty, 7.8, R, C.ink2); ty -= 10.4; });
      T(it.cantidad, X.q, top, 9.5, S, C.ink, "r");
      const p = datos.precios[i];
      T(p == null ? "a cotizar" : plata(p), X.pr, top, 9, R, p == null ? C.soft : C.ink, "r");
      T(k.filas[i] == null ? "—" : plata(k.filas[i]), X.st, top, 9.5, S, k.filas[i] == null ? C.soft : C.ink, "r");
      y = top - alto + 8;
      L(M, A4[0] - M, y, C.rule);
      y -= 18;
    });

    // ---- Totales + condiciones ----
    const lineas = [["Subtotal", plata(k.sub)]];
    if (datos.desc) lineas.push([`Descuento ${datos.desc}%`, "– " + plata(k.desc)]);
    if (datos.flete) lineas.push(["Flete e instalación", plata(datos.flete)]);
    if (datos.iva) { lineas.push(["Neto", plata(k.neto)]); lineas.push([`IVA ${datos.iva}%`, plata(k.iva)]); }
    const despues = [];
    if (k.ant != null) {
      despues.push([`Anticipo ${datos.ant}% para iniciar`, plata(k.ant)]);
      despues.push(["Saldo contra entrega", plata(k.saldo)]);
    }
    const conds = [
      "Las medidas son preliminares y se confirman en obra antes de fabricar. Si cambian, el precio se ajusta.",
      `Plazo de fabricación e instalación: ${datos.plazo ? datos.plazo + " días hábiles" : "a coordinar"}, desde el anticipo y la confirmación de medidas.`,
      ...(obra.condiciones_extra || []),
      ...(obra.no_incluye ? ["No incluye: " + obra.no_incluye] : []),
      "Formas de pago: efectivo, transferencia o depósito. Financiación a consultar.",
      `Precios en pesos argentinos${datos.val ? ", válidos por " + datos.val + " días" : ""}. El anticipo congela el precio.`
    ];
    const condLineas = conds.map(c => envolver(c, R, 8, 290));
    const altoCond = 20 + condLineas.reduce((s, l) => s + l.length * 10.5 + 3, 0);
    const altoTot = 20 + lineas.length * 15 + 36 + despues.length * 15 + 15;
    if (y - (Math.max(altoCond, altoTot) + 70) < PIE) nuevaPagina(false);

    const topBloque = y;
    T("Condiciones", M, y, 10, S, C.ink);
    let cy = y - 18;
    condLineas.forEach(ls => {
      T("—", M, cy, 8, R, C.soft);
      ls.forEach(l => { T(l, M + 12, cy, 8, R, C.ink2); cy -= 10.5; });
      cy -= 3;
    });
    const xl = 372, xr = A4[0] - M;
    let ty = topBloque;
    T("Resumen", xl, ty, 10, S, C.ink);
    ty -= 18;
    lineas.forEach(([e, v]) => { T(e, xl, ty, 8.5, R, C.ink2); T(v, xr, ty, 9, R, C.ink, "r"); ty -= 15; });
    L(xl, xr, ty + 4, C.terra, 1.6);
    ty -= 16;
    T("Total", xl, ty, 12, S, C.ink);
    T(plata(k.total), xr, ty, 16, S, C.terra, "r");
    ty -= 22;
    despues.forEach(([e, v]) => { T(e, xl, ty, 8.5, R, C.ink2); T(v, xr, ty, 9, R, C.ink, "r"); ty -= 15; });
    if (k.faltan) { T(`${k.faltan} ítem${k.faltan > 1 ? "s" : ""} a cotizar`, xr, ty, 7.5, R, C.soft, "r"); ty -= 15; }

    // firma
    y = Math.min(cy, ty) - 36;
    L(xr - 150, xr, y + 12, C.rule);
    T("Gabriel Levene", xr - 75, y, 9.5, S, C.ink, "c");
    T("Administrador · Skin Leather", xr - 75, y - 11, 7.5, R, C.soft, "c");

    // pie en todas las paginas
    const pags = pdf.getPages();
    pags.forEach((pg, i) => {
      page = pg;
      L(M, A4[0] - M, M + 14, C.rule);
      T("Cada pieza se fabrica a medida en nuestro taller de Córdoba.", M, M, 7.5, R, C.soft);
      T(`${i + 1} / ${pags.length}`, A4[0] - M, M, 7.5, R, C.soft, "r");
    });

    pdf.setTitle(`Presupuesto ${datos.numero} · ${obra.obra}`);
    pdf.setAuthor("Skin Leather");
    return await pdf.save();
  }

  const api = { armarPresupuestoObra, calcularObra: calcular, plataObra: plata };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else Object.assign(raiz, api);
})(typeof self !== "undefined" ? self : this);
