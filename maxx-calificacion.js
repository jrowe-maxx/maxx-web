// ===== MOTOR DE CALCULO (fusionado) =====
// ============================================================
// MAXX — Motor de Cálculo: Pensión AFORE (Ley 73 / Ley 97)
// Traducción fiel del Excel MAXX_Calificacion_MVP.xlsx
// ============================================================

var MAXX_UMA_MENSUAL = 113.14 * 30.4; // 3439.456
var MAXX_TOPE_25_UMA = 25 * MAXX_UMA_MENSUAL; // 85986.4
var MAXX_TASA_REAL_AFORE = 0.04;
var MAXX_COMISION_AFORE = 0.0055;
var MAXX_DENSIDAD_COTIZACION = 0.8;
var MAXX_DESCUENTO_SALARIAL_BLOQUE = 0.0667; // = (1.013)^5-1, derivado de crecimiento salarial real 1.3%/año (IMSS 1997-2018, vía Nexos)
var MAXX_RETIRO_PATRON = 0.02;
var MAXX_CYV_TRABAJADOR = 0.01125;
var MAXX_PMG_LEY73 = 10636.53;
var MAXX_PMG_LEY97 = 6600;
var MAXX_SEMANAS_MIN_LEY97 = 875;
var MAXX_SEMANAS_MIN_LEY73 = 500;
var MAXX_INCREMENTO_ESPERANZA_POR_ANIO = 0.95;
var MAXX_ESPERANZA_H = 15.7;
var MAXX_ESPERANZA_M = 20.2;

// Tabla CEAV patronal 2026, por multiplo de UMA (desde, cuota)
var MAXX_TABLA_CEAV = [
  [0, 0.0315], [1.01, 0.0368], [1.51, 0.0485], [2.01, 0.0556],
  [2.51, 0.0603], [3.01, 0.0636], [3.51, 0.0661], [4.01, 0.0751]
];

// Tabla Ley73 Art.167, 5 bandas (desde veces UMA, cuantia basica, incremento anual)
var MAXX_TABLA_LEY73 = [
  [0, 0.80, 0.00563], [1.01, 0.595, 0.012], [2.01, 0.29, 0.0195],
  [4.01, 0.163, 0.0235], [6.01, 0.13, 0.0245]
];

// Tabla de Costo Anual Promedio Ponderado del Plan MAXX, segun el PLAZO COMPROMETIDO
// (fuente: FAQ Pregunta 37, "Que cargos tiene el plan?"). Entre mas largo el plazo,
// mas eficiente (barata) la tasa. NO tiene relacion con retirarte antes de tiempo.
var MAXX_TABLA_COSTO_PLAZO = [
  [1.5, 0.0480], [5, 0.0230], [10, 0.0170], [15, 0.0160], [20, 0.0150], [25, 0.0140]
];

// Los planes se contratan a 10, 15, 20 o 25 años (máximo 25): el plan más largo que quepa en tus años al retiro.
function maxxPlazoPlan(anios) {
  anios = Math.max(0, Math.floor(anios || 0));
  return anios >= 25 ? 25 : anios >= 20 ? 20 : anios >= 15 ? 15 : anios >= 10 ? 10 : anios;
}
function maxxCostoAnualPorPlazo(plazoAnios) {
  var fila = MAXX_TABLA_COSTO_PLAZO[0];
  for (var i = 0; i < MAXX_TABLA_COSTO_PLAZO.length; i++) {
    if (MAXX_TABLA_COSTO_PLAZO[i][0] <= plazoAnios) fila = MAXX_TABLA_COSTO_PLAZO[i];
    else break;
  }
  return fila[1];
}

function maxxVlookupAprox(valor, tabla, colIndex) {
  var fila = tabla[0];
  for (var i = 0; i < tabla.length; i++) {
    if (tabla[i][0] <= valor) fila = tabla[i];
    else break;
  }
  return fila[colIndex];
}

function maxxEsperanzaVida(genero, edadRetiro) {
  var base = genero === 'H' ? MAXX_ESPERANZA_H : MAXX_ESPERANZA_M;
  var ajuste = (65 - edadRetiro) * MAXX_INCREMENTO_ESPERANZA_POR_ANIO;
  return Math.max(1, base + ajuste);
}

var MAXX_FACTOR_CALIBRACION_CONSAR = 0.79; // 1/1.27, cierra la brecha remanente tras corregir a tasa real

function maxxCalcularSaldoLey97(sueldoTopado, aniosCotizando, aniosHastaRetiro, tasaRCV, inflacion) {
  var tasaNeta = (1 + MAXX_TASA_REAL_AFORE) * (1 - MAXX_COMISION_AFORE) - 1;

  var saldoActual = 0;
  for (var k = 1; k <= 45; k++) {
    if (k > aniosCotizando) continue;
    var bloque = Math.floor((k - 1) / 5);
    var salarioHistorico = sueldoTopado / Math.pow(1 + MAXX_DESCUENTO_SALARIAL_BLOQUE, bloque);
    var aportacionAnual = salarioHistorico * 12 * tasaRCV * MAXX_DENSIDAD_COTIZACION;
    var factorCrecimiento = Math.pow(1 + tasaNeta, k);
    saldoActual += aportacionAnual * factorCrecimiento;
  }

  var aportacionAnualFutura = sueldoTopado * 12 * tasaRCV * MAXX_DENSIDAD_COTIZACION;
  var factorAnualidad = aniosHastaRetiro > 0 ? (Math.pow(1 + tasaNeta, aniosHastaRetiro) - 1) / tasaNeta : 0;
  var saldoProyectadoReal = saldoActual * Math.pow(1 + tasaNeta, aniosHastaRetiro) + aportacionAnualFutura * factorAnualidad;

  var saldoProyectadoNominal = saldoProyectadoReal * Math.pow(1 + inflacion, aniosHastaRetiro) * MAXX_FACTOR_CALIBRACION_CONSAR;

  return saldoProyectadoNominal;
}

function maxxCalcularPensionLey73(sueldoTopado, aniosCotizando, edadRetiro) {
  var semanas = aniosCotizando * 54;
  if (semanas < MAXX_SEMANAS_MIN_LEY73) return 0;

  var vecesUma = sueldoTopado / MAXX_UMA_MENSUAL;
  var cuantiaBasica = maxxVlookupAprox(vecesUma, MAXX_TABLA_LEY73, 1);
  var incrementoAnual = maxxVlookupAprox(vecesUma, MAXX_TABLA_LEY73, 2);
  var periodosIncremento = Math.max(0, (semanas - MAXX_SEMANAS_MIN_LEY73) / 52);
  var base = sueldoTopado * (cuantiaBasica + incrementoAnual * periodosIncremento);
  var factorEdad = Math.min(1, Math.max(0.75, 0.75 + 0.05 * (edadRetiro - 60)));
  var factorFox = 1.11;

  var pension = Math.max(Math.min(base * factorEdad * factorFox, sueldoTopado), MAXX_PMG_LEY73);
  return pension;
}

function maxxCalcularPension(params) {
  var sueldoTopado = Math.min(params.sueldoBruto, MAXX_TOPE_25_UMA);
  var aniosHastaRetiro = params.edadRetiro - params.edadActual;
  var vecesUma = sueldoTopado / MAXX_UMA_MENSUAL;
  var cuotaCEAV = maxxVlookupAprox(vecesUma, MAXX_TABLA_CEAV, 1);
  var tasaRCV = MAXX_RETIRO_PATRON + MAXX_CYV_TRABAJADOR + cuotaCEAV;
  var semanas = params.aniosCotizando * 54;

  if (params.ley73 === 'S') {
    return maxxCalcularPensionLey73(sueldoTopado, params.aniosCotizando, params.edadRetiro);
  }

  var saldoProyectado = maxxCalcularSaldoLey97(sueldoTopado, params.aniosCotizando, aniosHastaRetiro, tasaRCV, params.inflacion);
  var esperanzaVida = maxxEsperanzaVida(params.genero, params.edadRetiro);
  var pensionSaldo = saldoProyectado > 0 ? saldoProyectado / (esperanzaVida * 12) : 0;

  var aplicaPiso = semanas >= MAXX_SEMANAS_MIN_LEY97 && params.edadRetiro >= 60;
  var piso = aplicaPiso ? MAXX_PMG_LEY97 : 0;

  return Math.max(pensionSaldo, piso);
}


// ============================================================
// MAXX — Motor Año por Año: Acumulación, Desacumulación y Calificación
// Traducción fiel de la hoja "Motor" del Excel MAXX_Calificacion_MVP.xlsx
// ============================================================

// ---------- Desglose del fondo: ¿quién lo puso? (tú, el SAT vía deducibilidad, los rendimientos) ----------
// Tarifa anual ISR 2026 (Art. 152 LISR, Anexo 8 RMF 2026): [límite inferior, cuota fija, % excedente]
var MAXX_TARIFA_ISR_ANUAL = [
  [0.01, 0.00, 0.0192], [10135.12, 194.59, 0.0640], [86022.12, 5051.37, 0.1088],
  [151176.20, 12140.13, 0.1600], [175735.67, 16069.64, 0.1792], [210403.70, 22282.14, 0.2136],
  [424353.98, 67981.92, 0.2352], [668840.15, 125485.07, 0.3000], [1276925.99, 307910.81, 0.3200],
  [1702567.98, 444116.23, 0.3400], [5107703.93, 1601862.46, 0.3500]
];
var MAXX_UMA_ANUAL_2026 = 42794.64; // INEGI, vigente desde 1-feb-2026
function maxxISRAnual(base) {
  if (!(base > 0)) return 0;
  var fila = MAXX_TARIFA_ISR_ANUAL[0];
  for (var i = 0; i < MAXX_TARIFA_ISR_ANUAL.length; i++) {
    if (MAXX_TARIFA_ISR_ANUAL[i][0] <= base) fila = MAXX_TARIFA_ISR_ANUAL[i]; else break;
  }
  return fila[1] + (base - fila[0]) * fila[2];
}
// Deducción del año (en pesos de hoy, "reales") según la opción elegida:
//  '151': el menor entre la aportación, 10% del ingreso anual y 5 UMA anuales (Art. 151 fr. V).
//  '185': la aportación hasta $152,000 al año (tope fijo, Art. 185).
//  '93':  no deduce.
// Devolución = ISR sin deducir menos ISR con la deducción (tarifa anual Art. 152).
function maxxDeduccionAnio(op, aportAnual, ingresoAnual, tope185) {
  var tope151 = Math.min(0.10 * (ingresoAnual || 0), 5 * MAXX_UMA_ANUAL_2026);
  var vacio = { d151: 0, d185: 0, devolucion: 0, tope151: tope151 };
  if (op === '93' || !(aportAnual > 0) || !(ingresoAnual > 0)) return vacio;
  var d151 = op === '151' ? Math.min(aportAnual, tope151) : 0;
  var d185 = op === '185' ? Math.min(aportAnual, tope185) : 0;
  var devolucion = Math.max(0, maxxISRAnual(ingresoAnual) - maxxISRAnual(ingresoAnual - d151 - d185));
  return { d151: d151, d185: d185, devolucion: devolucion, tope151: tope151 };
}
function maxxBrutoDesdeNeto(neto) {
  if (!(neto > 0)) return 0;
  var lo = neto, hi = neto * 3, i;
  for (i = 0; i < 60; i++) {
    var mid = (lo + hi) / 2;
    if (mid - maxxISRAnual(mid) < neto) lo = mid; else hi = mid;
  }
  return Math.round((lo + hi) / 2);
}
function maxxFmt(x) { return '$' + Math.round(x).toLocaleString('es-MX'); }
function maxxFondoEnEdad(r, edad) {
  for (var i = 0; i < r.filas.length; i++) {
    if (r.filas[i].edad === edad && r.filas[i].solucionMaxx !== null && r.filas[i].solucionMaxx !== undefined) return r.filas[i].solucionMaxx;
  }
  return 0;
}
// Desglose del fondo y serie año por año: ¿cuánto pusiste tú, cuánto el SAT y cuánto los rendimientos?
function maxxDesgloseFondo(d, fondo, op, r) {
  var plazo = Math.max(0, (d.edadRetiro || 65) - (d.edadActual || 0));
  var aportAnual = (d.capacidadAhorro || 0) * 12;
  var ingresoAnual = d.tieneAfore === 'S' ? (d.sueldoBruto || 0) * 12 : maxxBrutoDesdeNeto((d.ingresoActual || 0) * 12);
  var aportado = 0, sat = 0, aportadoAj = 0, inf = 1 + d.inflacion, serie = [];
  for (var t = 0; t <= plazo; t++) {
    var M = (t === plazo) ? fondo : (r ? maxxFondoEnEdad(r, (d.edadActual || 0) + t) : 0);
    serie.push({ t: t, edad: (d.edadActual || 0) + t, bolsillo: aportado - sat, sat: sat, aportado: aportado,
                 rend: Math.max(0, M - aportado) });
    if (t < plazo) {
      var f = Math.pow(inf, t);
      aportado += aportAnual * f;
      aportadoAj += aportAnual * f * Math.pow(inf, plazo - t);
      // Cálculo en pesos de hoy: ingreso, aportación, UMA y tarifa suben con la inflación;
      // el tope de $152,000 del Art. 185 no se actualiza, así que en pesos de hoy se encoge.
      sat += maxxDeduccionAnio(op, aportAnual, ingresoAnual, 152000 / f).devolucion * f;
    }
  }
  var bolsillo = aportado - sat;
  var rendimientos = Math.max(0, fondo - aportado);
  var hoy = maxxDeduccionAnio(op, aportAnual, ingresoAnual, 152000);
  return { op: op, plazo: plazo, bolsillo: bolsillo, sat: sat, rendimientos: rendimientos, aportado: aportado, aportadoAj: aportadoAj,
           total: bolsillo + sat + rendimientos, aportAnual: aportAnual, ingresoAnual: ingresoAnual, hoy: hoy, serie: serie, fondo: fondo };
}
// Qué pasa al retirar, con los números del cliente (estimación ilustrativa; el impuesto definitivo se ajusta en la declaración anual).
function maxxRetiroOpcion(d, g, r) {
  var F = g.fondo, N = g.plazo, R = d.edadRetiro || 65;
  var U = MAXX_UMA_ANUAL_2026 * Math.pow(1 + d.inflacion, N); // UMA anual en el año de tu retiro
  var meses = Math.max(1, (r.esperanzaVida || 20) * 12);
  var mensual = F / meses;
  var o = { retencion: 0, lineas: [], titulo: '', texto: '' };
  if (g.op === '151') {
    if (R >= 65) {
      var exento = 90 * U, exceso = Math.max(0, F - exento);
      o.retencion = 0.20 * exceso;
      o.titulo = 'Retiras a los ' + R + ' (después de los 65)';
      o.lineas = [
        ['Retirando todo de una vez, queda exento hasta <span style="color:#5F5E5A;">(90 UMA de ese año)</span>', maxxFmt(exento)],
        ['Tu fondo', maxxFmt(F)],
        ['Parte que rebasa el tope', maxxFmt(exceso)],
        ['Retención provisional (20% de lo que rebasa)', maxxFmt(o.retencion)],
        ['O en pagos mensuales: exento hasta <span style="color:#5F5E5A;">(15 UMA al año)</span>', maxxFmt(15 * U / 12) + '/mes'],
        ['Tu fondo repartido en tu esperanza de vida', maxxFmt(mensual) + '/mes']
      ];
      o.texto = mensual <= 15 * U / 12
        ? 'En pagos mensuales, tu retiro queda dentro del tope exento: <strong>no pagas ISR</strong>.'
        : 'En pagos mensuales, una parte rebasa el tope exento y esa parte sí causa ISR.';
    } else {
      o.retencion = 0.20 * F;
      o.titulo = 'Retiras a los ' + R + ' (antes de los 65)';
      o.lineas = [
        ['Tu fondo', maxxFmt(F)],
        ['Retención provisional (20% de lo retirado)', maxxFmt(o.retencion)]
      ];
      o.texto = 'La exención del Art. 151 empieza a los 65. Antes, la aseguradora retiene 20% y en tu declaración anual se ajusta a tu tasa real (te pueden devolver o cobrar la diferencia).';
    }
  } else if (g.op === '185') {
    o.retencion = 0.35 * F;
    o.titulo = 'Retiras a los ' + R;
    o.lineas = [
      ['Tu fondo', maxxFmt(F)],
      ['Retención provisional (tasa máxima, 35% en 2026)', maxxFmt(o.retencion)]
    ];
    o.texto = 'Con Art. 185, al retirar <strong>la aseguradora retiene la tasa máxima de impuestos (35% en 2026)</strong>, sin importar tu edad. En tu declaración anual <strong>te devuelven la diferencia</strong> contra tu tasa real. Si retiras antes de terminar tu plazo, además se te descuentan los cargos de las Condiciones Generales.';
  } else {
    if (R >= 60) {
      o.titulo = 'Retiras a los ' + R + ' (60+ años y más de 5 años en el plan)';
      o.lineas = [
        ['Tu fondo', maxxFmt(F)],
        ['Impuesto al retirar', '$0']
      ];
      o.texto = 'Con 60 años o más y al menos 5 años en el plan, <strong>no pagas impuestos y no hay límite</strong>.';
    } else {
      var interes = Math.max(0, F - g.aportadoAj);
      o.retencion = 0.20 * interes;
      o.titulo = 'Retiras a los ' + R + ' (antes de los 60)';
      o.lineas = [
        ['Tu fondo', maxxFmt(F)],
        ['Intereses reales aprox. <span style="color:#5F5E5A;">(rendimiento menos inflación)</span>', maxxFmt(interes)],
        ['Impuesto: 20% de tus intereses reales', maxxFmt(o.retencion)]
      ];
      o.texto = 'Antes de los 60 (o de 5 años en el plan), pagas <strong>20% sobre tus intereses reales</strong> (el rendimiento después de restar la inflación), no sobre lo que aportaste.';
    }
  }
  o.neto = F - o.retencion;
  return o;
}

var MAXX_COL_BOLSILLO = '#042C53', MAXX_COL_SAT = '#EF9F27', MAXX_COL_REND = '#639922';

function maxxFilaHTML(a, b, fuerte) {
  return '<div style="display:flex;justify-content:space-between;gap:10px;padding:5px 0;border-top:1px solid #E6E4DA;font-size:13px;line-height:1.35;color:#3D3B36;' + (fuerte ? 'font-weight:800;color:#042C53;' : '') + '"><span>' + a + '</span><span style="white-space:nowrap;">' + b + '</span></div>';
}
function maxxTablaDeduccionHTML(g, d) {
  var h = g.hoy, m = maxxFmt;
  if (g.op === '93') {
    return '<div style="margin-top:10px;background:#F5F4F0;border-radius:8px;padding:10px;font-size:13px;color:#3D3B36;line-height:1.45;">' +
      '<div style="font-size:13px;color:#042C53;font-weight:800;margin-bottom:4px;">Con Art. 93 no deduces tus aportaciones</div>' +
      'Todo el dinero sale de tu bolsillo. A cambio, cuando te retiras con 60 años o más y más de 5 años en el plan, <strong>no pagas impuestos</strong> por lo que retiras, sin límite.</div>';
  }
  var ded = h.d151 + h.d185;
  var limite = g.op === '151' ? h.tope151 : 152000;
  var isrSin = maxxISRAnual(g.ingresoAnual), isrCon = maxxISRAnual(g.ingresoAnual - ded);
  var tasa = ded > 0 ? Math.round(100 * h.devolucion / ded) : 0;
  var porque = g.op === '151'
    ? 'la ley te deja deducir lo menor entre el 10% de lo que ganas (' + m(0.10 * g.ingresoAnual) + ') y 5 UMA (' + m(5 * MAXX_UMA_ANUAL_2026) + ')'
    : 'la ley te deja deducir hasta ' + m(152000) + ' al año';
  var neto = (d && d.tieneAfore !== 'S') ? (d.ingresoActual || 0) : 0;
  var num = function(n, t) { return '<span style="display:inline-block;background:#042C53;color:#fff;border-radius:50%;width:18px;height:18px;line-height:18px;text-align:center;font-size:11px;font-weight:700;margin-right:6px;">' + n + '</span>' + t; };
  var paso = function(n, t, v, fuerte) {
    return '<div style="display:flex;justify-content:space-between;gap:10px;padding:7px 0;border-top:1px solid #E6E4DA;font-size:13px;line-height:1.4;color:#3D3B36;' + (fuerte ? 'font-weight:800;color:#042C53;font-size:14px;' : '') + '"><span>' + num(n, t) + '</span><span style="white-space:nowrap;font-weight:700;color:#042C53;">' + v + '</span></div>';
  };
  var html = '<div style="margin-top:10px;background:#F5F4F0;border-radius:8px;padding:10px;">' +
    '<div style="font-size:14px;color:#042C53;font-weight:800;margin-bottom:4px;">¿Cuánto te regresa el SAT el primer año?</div>' +
    '<div style="font-size:13px;color:#3D3B36;line-height:1.45;margin-bottom:6px;"><strong>Deducir no es que te devuelvan lo que aportas.</strong> Es que el SAT te cobra impuesto sobre un ingreso <strong>más bajo</strong>, y por eso pagas menos. La diferencia es lo que "te regresa".</div>' +
    paso(1, 'Ganas al año, antes de impuestos' + (neto ? '<br><span style="font-size:12px;color:#5F5E5A;font-weight:400;">(tus ' + m(neto) + '/mes libres de impuestos equivalen a ≈ ' + m(g.ingresoAnual / 12) + '/mes antes de impuestos)</span>' : ''), m(g.ingresoAnual)) +
    paso(2, 'Aportas al año ' + m(g.aportAnual) + ', y ' + porque + '. <strong>Deduces</strong>', m(ded)) +
    (g.aportAnual > limite + 1 ? '<div style="font-size:12px;color:#5F5E5A;line-height:1.4;padding:0 0 6px 24px;">Los ' + m(g.aportAnual - limite) + ' restantes de tu aportación van a tu fondo, pero no se deducen. Por eso, aunque aportes más, esta devolución no cambia: el tope es ' + m(limite) + ' al año.</div>' : '') +
    paso(3, 'Sin deducir, el SAT te cobraría de impuesto', m(isrSin)) +
    paso(4, 'Deduciendo, el SAT calcula tu impuesto como si ganaras ' + m(g.ingresoAnual - ded) + ' y te cobra', m(isrCon)) +
    paso(5, '<strong>Pagas menos: el SAT te regresa</strong>', m(h.devolucion), true) +
    '<div style="font-size:12px;color:#5F5E5A;line-height:1.45;padding-top:6px;border-top:1px solid #E6E4DA;">El impuesto se calcula con la tarifa anual del SAT 2026. Por cada $100 que deduces, te ahorras ≈ $' + tasa + ' de impuesto. Entre más ganas, más ahorras. Ese ahorro lo sumamos a tu plan.</div></div>';
  return html;
}

// ---------- Gráfica de línea de tiempo (área apilada) ----------
var MAXX_TL = { X0: 40, X1: 318, YB: 170, YT: 34 };
function maxxTimelineSVG(g, N) {
  var L = MAXX_TL, S = g.serie;
  var maxV = 1;
  S.forEach(function(p) { maxV = Math.max(maxV, p.bolsillo + p.sat + p.rend); });
  var X = function(t) { return L.X0 + (N > 0 ? t / N : 0) * (L.X1 - L.X0); };
  var Y = function(v) { return L.YB - (v / maxV) * (L.YB - L.YT); };
  var area = function(tope, base) {
    var pts = [], i;
    for (i = 0; i < S.length; i++) pts.push(X(S[i].t).toFixed(1) + ',' + Y(tope(S[i])).toFixed(1));
    for (i = S.length - 1; i >= 0; i--) pts.push(X(S[i].t).toFixed(1) + ',' + Y(base(S[i])).toFixed(1));
    return pts.join(' ');
  };
  var capas =
    '<polygon points="' + area(function(p) { return p.bolsillo; }, function() { return 0; }) + '" fill="' + MAXX_COL_BOLSILLO + '"/>' +
    '<polygon points="' + area(function(p) { return p.bolsillo + p.sat; }, function(p) { return p.bolsillo; }) + '" fill="' + MAXX_COL_SAT + '"/>' +
    '<polygon points="' + area(function(p) { return p.bolsillo + p.sat + p.rend; }, function(p) { return p.bolsillo + p.sat; }) + '" fill="' + MAXX_COL_REND + '"/>';
  var x18 = X(Math.min(N, 1.5));
  var marcas =
    '<line x1="' + x18.toFixed(1) + '" y1="26" x2="' + x18.toFixed(1) + '" y2="' + L.YB + '" stroke="#5F5E5A" stroke-width="1.5" stroke-dasharray="4 3"/>' +
    '<text x="' + (x18 + 5).toFixed(1) + '" y="40" font-size="12" font-weight="700" fill="#042C53">Mes 18: termina tu base</text>' +
    '<text x="' + L.X1 + '" y="16" font-size="13" font-weight="800" fill="#3B6D11" text-anchor="end">A los ' + S[N].edad + ': ' + maxxFmt(S[N].bolsillo + S[N].sat + S[N].rend) + '</text>';
  var ejes = '<line x1="' + L.X0 + '" y1="' + L.YB + '" x2="' + L.X1 + '" y2="' + L.YB + '" stroke="#B4B2A9" stroke-width="1"/>';
  var paso = N <= 12 ? 2 : 5;
  for (var t = 0; t <= N; t += paso) {
    ejes += '<text x="' + X(t).toFixed(1) + '" y="187" font-size="12" fill="#3D3B36" text-anchor="middle">' + S[t].edad + '</text>';
  }
  if (N % paso !== 0) ejes += '<text x="' + X(N).toFixed(1) + '" y="187" font-size="12" fill="#3D3B36" text-anchor="middle">' + S[N].edad + '</text>';
  ejes += '<text x="' + ((L.X0 + L.X1) / 2) + '" y="202" font-size="12" fill="#5F5E5A" text-anchor="middle">Tu edad</text>';
  var linea = '<line id="maxx-linea-edad" x1="' + X(N).toFixed(1) + '" y1="' + L.YT + '" x2="' + X(N).toFixed(1) + '" y2="' + L.YB + '" stroke="#fff" stroke-width="2" stroke-dasharray="3 2"/>';
  return '<svg viewBox="0 0 330 208" width="100%" role="img" aria-label="Cómo crece tu fondo año con año">' + capas + marcas + ejes + linea + '</svg>';
}
function maxxResumenEdadHTML(p) {
  var tot = p.bolsillo + p.sat + p.rend;
  var linea = function(col, txt, v) {
    return '<div style="display:flex;justify-content:space-between;gap:8px;font-size:13px;color:#3D3B36;margin-top:4px;"><span><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:' + col + ';margin-right:6px;"></span>' + txt + '</span><span style="font-weight:700;">' + maxxFmt(v) + '</span></div>';
  };
  return '<div style="font-size:13px;color:#042C53;font-weight:800;">A los ' + p.edad + ' años' + (p.t === 0 ? ' (hoy)' : ' (año ' + p.t + ' de tu plan)') + '</div>' +
    linea(MAXX_COL_BOLSILLO, 'Lo que has puesto de tu bolsillo', p.bolsillo) + linea(MAXX_COL_SAT, 'Lo que te regresó el SAT', p.sat) + linea(MAXX_COL_REND, 'Intereses que ha generado tu dinero', p.rend) +
    '<div style="display:flex;justify-content:space-between;font-size:14px;color:#3B6D11;font-weight:800;border-top:1px solid #E6E4DA;margin-top:6px;padding-top:5px;"><span>Tu fondo</span><span>' + maxxFmt(tot) + '</span></div>';
}

// ---------- Datos de producto (Condiciones Generales del plan 2026, Banxico) ----------
var MAXX_UDI_HOY = 8.93;            // valor de la UDI, Banxico, 25-nov-2026
var MAXX_CARGO_ADMIN_TRIM_MAX = 0.015;  // CG: "hasta 1.5% trimestral vencido" sobre el Saldo Inicial (por trimestres que faltan)
var MAXX_CARGO_GESTION_MES_MAX = 0.001; // CG: "hasta 0.1% mensual anticipado" (por meses que faltan)
var MAXX_CARGO_FIJO_UDIS = 25;          // CG: "hasta 25 UDIS mensuales" (por meses que faltan)
var MAXX_BONO_ADMIN_INICIAL = 4 * 0.009; // cargo administrativo 0.9% trim. del periodo inicial (≈4 trimestres sobre el Bono que se va generando)
var MAXX_BONO_GESTION_ANUAL = 12 * 0.001; // gestión 0.1% mensual, todo el plazo

// Cargos al hacer Retiro Total dentro del plazo comprometido (Condiciones Generales). Tope: el Saldo Inicial.
function maxxCargosRetiroTotal(saldoInicial, mesesFaltan, udi) {
  var c = saldoInicial * (MAXX_CARGO_ADMIN_TRIM_MAX * (mesesFaltan / 3) + MAXX_CARGO_GESTION_MES_MAX * mesesFaltan) +
          MAXX_CARGO_FIJO_UDIS * udi * mesesFaltan;
  return Math.min(c, saldoInicial);
}
// Bono de Fidelidad: % de la aportación comprometida anual según plazo y monto (tabla de las CG 2026).
function maxxBonoPct(plazo, aportAnual) {
  if (plazo < 10 || aportAnual < 12000) return 0;
  var col = aportAnual >= 90000 ? 3 : aportAnual >= 60000 ? 2 : aportAnual >= 36000 ? 1 : 0;
  var fila = plazo >= 20 ? [55, 65, 75, 100] : (plazo >= 15 ? [30, 40, 50, 60] : [5, 15, 25, 35]);
  return fila[col] / 100;
}
function maxxBono(d, plazo) {
  var A12 = 12 * (d.capacidadAhorro || 0);
  var pct = maxxBonoPct(plazo, A12), B0 = pct * A12;
  var tBruta = Math.min((d.inflacion || 0) + 0.05, 0.09);
  var tNeta = Math.max(0, tBruta - MAXX_BONO_GESTION_ANUAL);
  var n = Math.max(0, plazo - 0.5);
  // Siguiente nivel de aportación (si existe) para invitar a subir la aportación
  var niveles = [36000, 60000, 90000], sig = null;
  for (var i = 0; i < niveles.length; i++) {
    if (A12 < niveles[i]) {
      var pctS = maxxBonoPct(plazo, niveles[i]);
      if (pctS > pct) sig = { mensual: niveles[i] / 12, pct: pctS, monto: pctS * niveles[i] };
      break;
    }
  }
  return { pct: pct, B0: B0, A12: A12, tBruta: tBruta, tNeta: tNeta,
           bruto: B0 * Math.pow(1 + tBruta, n), neto: B0 * (1 - MAXX_BONO_ADMIN_INICIAL) * Math.pow(1 + tNeta, n), sig: sig };
}
// Impuesto estimado al retirar (por cancelación) en el año T según la opción elegida
function maxxImpuestoCancelacion(d, g, T, monto, totalT) {
  var op = g.op, edad = (d.edadActual || 0) + T;
  if (op === '151') return edad >= 65 ? 0 : 0.20 * monto;
  if (op === '185') return 0.35 * monto;
  if (edad >= 60 && T >= 5) return 0;
  return 0.20 * Math.max(0, monto - (g.aportAnual || 0) * T); // 20% sobre intereses reales (aprox.: monto menos lo aportado)
}

function maxxComposicionHTML(d, r, pensionMensual, sq) {
  var m = maxxFmt;
  var cub = Math.max(0, Math.min(1, (r.califCon || 0) / 100));
  var total = r.necesidadTotal || 0;
  var anios = Math.round(r.esperanzaVida || 0);
  var fila = function(a, b, col) {
    return '<div style="display:flex;justify-content:space-between;gap:10px;margin-bottom:6px;"><span style="font-size:13px;color:#5F5E5A;line-height:1.35;">' + a + '</span><span style="font-size:13px;font-weight:700;white-space:nowrap;color:' + (col || '#042C53') + ';">' + b + '</span></div>';
  };
  var h = '<div style="font-size:13px;color:#042C53;font-weight:800;margin-bottom:4px;">¿Cuánto de tu retiro cubre tu plan?</div>' +
    '<div style="font-size:12px;color:#5F5E5A;line-height:1.4;margin-bottom:8px;">Es lo que gastarías en tu retiro, mes a mes, hasta los <strong>' + Math.round((d.edadRetiro || 65) + (r.esperanzaVida || 0)) + ' años</strong> (tu esperanza de vida: ≈ ' + anios + ' años después de retirarte). Tu fondo no se gasta de golpe: mientras lo vas usando, el saldo que queda sigue generando intereses.</div>' + (sq || '') +
    fila('Lo que gastarías en tu retiro <span style="font-weight:400;">(en pesos de cada año)</span>', m(total));
  if ((r.pensionFondeada || 0) > 1) h += fila('Lo cubre tu pensión IMSS/AFORE', m(r.pensionFondeada));
  if ((r.ahorroFondeado || 0) > 1) h += fila('Lo cubre tu ahorro actual', m(r.ahorroFondeado));
  h += fila('Lo cubre tu plan MAXX', m(cub * total), '#3B6D11');
  if (cub < 0.995) h += fila('Lo que aún falta por cubrir', m((1 - cub) * total), '#A32D2D');
  else h += '<div style="font-size:13px;color:#3B6D11;font-weight:700;margin-bottom:6px;">¡Tu retiro queda cubierto!</div>';
  if ((pensionMensual || 0) > 1) h += fila('Tu pensión AFORE al retiro <span style="font-weight:400;">(mensual, pesos de ese momento)</span>', m(pensionMensual));
  return h + '<div style="height:6px;"></div>';
}

function maxxPasosHTML(d, g, r, ret) {
  var A = d.capacidadAhorro || 0, inf = d.inflacion, N = maxxPlazoPlan(g.plazo);
  var aport18 = 12 * A + 6 * A * (1 + inf);
  var gNeta = r.tasaSolucionNeta || 0;
  var fParo = Math.min(g.fondo, aport18 * Math.pow(1 + gNeta, Math.max(0, N - 1.5)));
  var bono = maxxBono(d, N);
  var m = maxxFmt;
  var gris = function(t) { return '<span style="color:#5F5E5A;">' + t + '</span>'; };
  var sec = function(id, titulo, cuerpo) {
    var abierto = (window.maxxAcordeon || {})[id];
    return '<div style="margin-top:7px;">' +
      '<button type="button" data-acordeon="' + id + '" style="border:none;background:#E8EEF4;border-radius:8px;padding:11px 12px;width:100%;text-align:left;color:#042C53;font-size:14px;font-weight:700;cursor:pointer;">' + titulo + ' ' + (abierto ? '▲' : '▼') + '</button>' +
      '<div style="display:' + (abierto ? 'block' : 'none') + ';background:#fff;border:1px solid #E6E4DA;border-radius:8px;padding:12px;margin-top:4px;font-size:13px;color:#3D3B36;line-height:1.5;">' + cuerpo + '</div></div>';
  };
  var caja = function(titulo, cuerpo) {
    return '<div style="background:#F5F4F0;border-radius:8px;padding:10px;margin-top:10px;"><div style="font-size:13px;color:#042C53;font-weight:800;margin-bottom:3px;">' + titulo + '</div>' + cuerpo + '</div>';
  };

  // 1) Primeros 18 meses
  var A9 = 9 * A;
  var cargos9 = maxxCargosRetiroTotal(A9, Math.max(0, 12 * N - 9), MAXX_UDI_HOY);
  var perdido = A9 > 0 ? Math.min(1, cargos9 / A9) : 1;
  var beneficio1 = g.op === '93'
    ? 'Con Art. 93 no hay devolución de impuestos: el beneficio llega al final, cuando retiras sin pagar impuestos.'
    : 'En tu declaración anual, el SAT te regresa aprox. <strong>' + m(g.hoy.devolucion) + '</strong> por lo que aportas en este primer año.';
  var cancel18 = perdido >= 0.995
    ? 'Con tu plazo de ' + N + ' años, <strong>perderías todo lo que hayas aportado</strong>: la aseguradora lo aplica a cubrir los cargos de todo el tiempo que faltaba por aportar de tu plan.'
    : 'Con tu plazo de ' + N + ' años, perderías cerca del <strong>' + Math.round(perdido * 100) + '%</strong> de lo que hayas aportado: la aseguradora lo aplica a cubrir los cargos del tiempo que faltaba por aportar de tu plan.';
  var p1 = 'Aportas <strong>' + m(A) + ' al mes</strong> durante tus primeros 18 meses (≈ <strong>' + m(aport18) + '</strong> en total, con el ajuste de febrero). Es el compromiso inicial de tu plan: ese saldo se queda invertido y no se puede retirar.<br>' + beneficio1 +
    caja('¿Y si el plan se cancela en estos 18 meses?', cancel18 + ' Por eso son tu base: <strong>cúmplelos y empiezas a ganar flexibilidad</strong>.');

  // 2) Bono
  var p2;
  if (bono.pct > 0) {
    p2 = 'Es un <strong>premio por tu constancia</strong>. Con tu aportación de <strong>' + m(bono.A12) + '</strong> en el primer año y tu plazo de ' + N + ' años, te corresponde un bono de <strong>' + Math.round(bono.pct * 100) + '%</strong>: <strong>' + m(bono.B0) + '</strong> que la aseguradora suma a tu plan.' +
      '<br>Ese bono se invierte durante todos los años de tu plazo. Al terminarlo, ya con los cargos del plan descontados, <strong>valdrá aprox. ' + m(bono.neto) + '</strong> y se suma a tu fondo.' +
      '<br>Se gana siendo constante: pagando tus aportaciones a tiempo y sin vaciar tu saldo.' +
      (bono.sig ? '<div style="background:#EAF3DE;border-radius:8px;padding:10px;margin-top:10px;color:#3B6D11;">Hoy, con <strong>' + m(A) + ' al mes</strong>, tu Bono es de <strong>' + Math.round(bono.pct * 100) + '%</strong>.<br>Si subes a <strong>' + m(bono.sig.mensual) + ' al mes</strong>, tu Bono sube a <strong>' + Math.round(bono.sig.pct * 100) + '%</strong> (' + m(bono.sig.monto) + ' al inicio).</div>' : '');
  } else {
    p2 = 'Con tu plazo y tu aportación de hoy el plan no incluye Bono de Fidelidad.' +
      (bono.sig ? '<div style="background:#EAF3DE;border-radius:8px;padding:10px;margin-top:10px;color:#3B6D11;">Si aportas <strong>' + m(bono.sig.mensual) + ' al mes</strong>, sí obtienes un Bono de <strong>' + Math.round(bono.sig.pct * 100) + '%</strong>.</div>' : '');
  }

  // 3) Mes 19 en adelante
  var extra = Math.max(0, g.fondo - fParo);
  var p3 = 'Al cumplir los 18 meses de aportaciones (la base de tu plan), <strong>ganas una gran flexibilidad</strong>:' +
    '<br>• Puedes <strong>subir o bajar tu aportación</strong> (si la bajas, tu Bono se ajusta; si la subes, no cambia).' +
    '<br>• Puedes <strong>descansar hasta 12 meses</strong> sin aportar, avisando por escrito 5 días hábiles antes; tu Bono sigue vigente.' +
    '<br>• Puedes <strong>retirar una parte</strong> de lo que aportaste después del mes 18 (cargo de 1% más impuestos).' +
    '<br>• Puedes <strong>dejar de aportar</strong>: tu plan sigue vivo, pero pierdes tu Bono.' +
    caja('¿Qué pasa con tu fondo a los ' + g.serie[N].edad + ' años?',
      maxxFilaHTML('Si sigues aportando tus ' + m(A) + ' al mes (que suben con la inflación)', m(g.fondo), true) +
      maxxFilaHTML('Si dejas de aportar después del mes 18 ' + gris('(tu dinero sigue invertido, sin Bono)'), '≈ ' + m(fParo)) +
      '<div style="margin-top:6px;color:#3B6D11;font-weight:700;">¡Tu constancia vale ' + m(extra) + ' más! Cada año que sigues aportando construye tu libertad.</div>');

  // 4) Cancelar
  var anios = [];
  [2, Math.round(N / 4), Math.round(N / 2), Math.round(3 * N / 4)].forEach(function(t) {
    if (t >= 2 && t < N && anios.indexOf(t) === -1) anios.push(t);
  });
  var celda = 'padding:5px 2px;font-size:12px;text-align:right;border-top:1px solid #E6E4DA;';
  var filasC = anios.map(function(T) {
    var s = g.serie[T], total = s.bolsillo + s.sat + s.rend;
    var ini = Math.min(total, aport18 * Math.pow(1 + gNeta, T - 1.5));
    var cargos = maxxCargosRetiroTotal(ini, 12 * (N - T), MAXX_UDI_HOY * Math.pow(1 + inf, T));
    var tras = (total - cargos) * 0.99;
    var imp = maxxImpuestoCancelacion(d, g, T, tras, total);
    var devuelven = tras - imp, pierdes = total - devuelven;
    return '<tr><td style="' + celda + 'text-align:left;">Año ' + T + ' ' + gris('(' + s.edad + ' años)') + '</td>' +
      '<td style="' + celda + '">' + m(total) + '</td><td style="' + celda + 'font-weight:700;color:#042C53;">' + m(devuelven) + '</td>' +
      '<td style="' + celda + 'color:#5F5E5A;">' + Math.round(100 * pierdes / total) + '%</td></tr>';
  }).join('');
  var th = 'padding:3px 2px;text-align:right;font-size:12px;color:#5F5E5A;font-weight:600;';
  var impTxt = g.op === '151' ? 'Con Art. 151, antes de los 65 la aseguradora retiene 20% de lo que retiras.'
    : g.op === '185' ? 'Con Art. 185, la aseguradora retiene la tasa máxima (35% en 2026) y en tu declaración anual te devuelven la diferencia.'
    : 'Con Art. 93, antes de los 60 años o de 5 años en el plan, pagas 20% sobre tus intereses reales.';
  var p4 = 'Tu plan está hecho para llegar a su meta. Si decides cancelarlo antes, la aseguradora te devuelve tu saldo <strong>menos los cargos por el tiempo que faltaba para completar tu plazo</strong>, 1% por retiro y los impuestos que marca la ley; además, pierdes tu Bono.' +
    '<br><strong>Entre más lejos estés del final, más pierdes; entre más cerca, menos.</strong>' +
    (anios.length ? '<table style="width:100%;border-collapse:collapse;margin-top:8px;display:table;"><tr><th style="' + th + 'text-align:left;">Si cancelas…</th><th style="' + th + '">Tu fondo</th><th style="' + th + '">Te devuelven</th><th style="' + th + '">Pierdes</th></tr>' + filasC + '</table>' : '') +
    '<div style="margin-top:8px;color:#5F5E5A;font-size:12px;line-height:1.4;">Pierdes = cargos + 1% por retiro + impuestos, como % de tu fondo. ' + impTxt + '</div>';

  // 5) Retiro
  var p5 = '<div style="font-weight:800;color:#042C53;margin-bottom:2px;">' + ret.titulo + '</div>' +
    ret.lineas.map(function(l) { return maxxFilaHTML(l[0], l[1]); }).join('') +
    maxxFilaHTML('Te queda, aprox. ' + gris('(retiro total)'), m(ret.neto), true) +
    '<div style="margin-top:8px;">' + ret.texto + '</div>';

  return sec('p1', '1 · Tus primeros 18 meses', p1) + sec('p2', '2 · Tu Bono de Fidelidad', p2) + sec('p3', '3 · Del mes 19 en adelante', p3) +
         sec('p4', '4 · Si necesitas cancelar', p4) + sec('p5', '5 · Al llegar a tu retiro', p5);
}

function maxxComparativoHTML(d, fondo, r, opActual) {
  var ops = ['151', '185', '93'];
  var datos = ops.map(function(op) {
    var g = maxxDesgloseFondo(d, fondo, op, r);
    return { op: op, g: g, ret: maxxRetiroOpcion(d, g, r) };
  });
  var m = maxxFmt;
  var cols = 'display:grid;grid-template-columns:1.15fr 1fr 1fr 1fr;align-items:center;';
  var fila = function(nombre, fn, fuerte) {
    return '<div style="' + cols + 'border-top:1px solid #E6E4DA;padding:5px 0;font-size:12px;">' +
      '<div style="color:#5F5E5A;padding-right:4px;line-height:1.3;">' + nombre + '</div>' +
      datos.map(function(x) { return '<div style="text-align:right;padding:2px 3px;color:#042C53;' + (fuerte ? 'font-weight:800;' : '') + (x.op === opActual ? 'background:#E8EEF4;' : '') + '">' + fn(x) + '</div>'; }).join('') + '</div>';
  };
  var enc = '<div style="' + cols + 'padding:4px 0;"><div></div>' + datos.map(function(x) {
    return '<div style="text-align:right;padding:2px 3px;font-size:13px;font-weight:800;color:#042C53;' + (x.op === opActual ? 'background:#E8EEF4;' : '') + '">Art. ' + x.op + '</div>';
  }).join('') + '</div>';
  datos.forEach(function(x) { x.ganancia = x.ret.neto - x.g.bolsillo; });
  var mejor = datos.slice().sort(function(a, b) { return b.ganancia - a.ganancia; })[0];
  var d151 = datos[0], d93 = datos[2];
  var frase = 'Con tus números, la opción que más te deja es el <strong>Art. ' + mejor.op + '</strong>.';
  if (Math.abs(d151.ret.neto - d93.ret.neto) < 1) {
    frase += ' Con Art. 151 y Art. 93 llegas al mismo fondo y ninguno paga impuestos al retirar; la diferencia está en lo que sale de tu bolsillo: con el 151, el SAT te regresa ' + m(d151.g.sat) + ' en el camino.';
  }
  return '<div style="margin-top:12px;"><div style="font-size:13px;color:#042C53;font-weight:800;margin-bottom:4px;">Las tres opciones con TUS números</div>' + enc +
    fila('Pones de tu bolsillo', function(x) { return m(x.g.bolsillo); }) +
    fila('El SAT te regresa en el camino', function(x) { return m(x.g.sat); }) +
    fila('Tu fondo al retiro', function(x) { return m(x.g.fondo); }) +
    fila('Impuesto al retirar ' + '<span style="color:#5F5E5A;">(retención)</span>', function(x) { return m(x.ret.retencion); }) +
    fila('Te queda al retirar', function(x) { return m(x.ret.neto); }) +
    fila('Tu ganancia <span style="color:#5F5E5A;">(lo que te queda menos lo que pusiste)</span>', function(x) { return m(x.ganancia); }, true) +
    '<div style="font-size:12px;color:#3D3B36;line-height:1.45;margin-top:8px;">' + frase + '</div></div>';
}

function maxxBloqueOpcionHTML(d, fondo, r) {
  var op = window.maxxOpcion || '151';
  var g = maxxDesgloseFondo(d, fondo, op, r);
  if (!(g.total > 0)) return '';
  var ret = maxxRetiroOpcion(d, g, r);
  var N = g.plazo, m = maxxFmt;
  var U = MAXX_UMA_ANUAL_2026 * Math.pow(1 + d.inflacion, N);
  var pill = function(v, t) {
    var act = v === op;
    return '<button type="button" data-opcion="' + v + '" style="flex:1;padding:9px 4px;border-radius:8px;border:1.5px solid ' + (act ? '#042C53' : '#D3D1C7') + ';background:' + (act ? '#042C53' : '#fff') + ';color:' + (act ? '#fff' : '#5F5E5A') + ';font-size:13px;font-weight:700;cursor:pointer;">' + t + '</button>';
  };
  var nota151 = 'Plan de retiro deducible: lo que aportas lo deduces en tu declaración (el SAT te regresa una parte cada año) y, si te retiras después de los 65 años, <strong>no pagas impuestos al retirar hasta un límite</strong>: ' + m(90 * U) + ' en una sola exhibición, o ' + m(15 * U / 12) + ' al mes.';
  if ((d.edadRetiro || 65) < 65) nota151 += ' Como te retiras antes de los 65, esa exención aún no aplica.';
  else nota151 += g.fondo <= 90 * U ? ' <strong>Tu fondo queda por debajo de ese límite: no pagarías impuestos.</strong>' : ' Tu fondo rebasa ese límite: la parte excedente sí paga impuestos.';
  var nota = {
    '151': nota151,
    '185': 'Pensado para tus excedentes (es una póliza aparte de la del Art. 151): deduces tus aportaciones hasta $152,000 al año y, al retirar, la aseguradora te retiene la tasa máxima (35% en 2026) y en tu declaración anual te devuelven la diferencia.',
    '93': 'Seguro de vida con inversión: no deduces tus aportaciones, pero si te retiras con 60 años o más y más de 5 años en el plan, no pagas impuestos al retirar, sin límite.'
  }[op];
  var partes = [
    { nombre: 'Lo que pones de TU bolsillo', val: g.bolsillo, color: MAXX_COL_BOLSILLO },
    { nombre: 'Impuesto que ahorras al deducir', val: g.sat, color: MAXX_COL_SAT },
    { nombre: 'Intereses que genera tu dinero (interés sobre interés)', val: g.rendimientos, color: MAXX_COL_REND }
  ].filter(function(p) { return p.val > 0.5; });
  var R = 54, C = 2 * Math.PI * R, acum = 0, aros = '';
  partes.forEach(function(p) {
    var largo = (p.val / g.total) * C;
    aros += '<circle cx="70" cy="70" r="' + R + '" fill="none" stroke="' + p.color + '" stroke-width="26" stroke-dasharray="' + largo.toFixed(2) + ' ' + (C - largo).toFixed(2) + '" stroke-dashoffset="' + (-acum).toFixed(2) + '" transform="rotate(-90 70 70)"/>';
    acum += largo;
  });
  var leyenda = partes.map(function(p) {
    var pct = Math.round(100 * p.val / g.total);
    return '<div style="display:flex;align-items:flex-start;gap:6px;margin-bottom:6px;"><div style="width:11px;height:11px;border-radius:50%;background:' + p.color + ';margin-top:3px;flex:none;"></div>' +
      '<div style="font-size:13px;color:#3D3B36;line-height:1.3;"><strong>' + pct + '%</strong> · ' + m(p.val) + '<br><span style="color:#5F5E5A;font-size:12px;">' + p.nombre + '</span></div></div>';
  }).join('');
  var abierto = !!window.maxxPanelAbierto;
  var slider = '<input type="range" id="maxx-slider-edad" min="0" max="' + N + '" value="' + N + '" step="1" style="width:100%;margin:6px 0 0;">';
  var panel =
    '<div id="maxx-panel-plan" style="display:' + (abierto ? 'block' : 'none') + ';background:#fff;border-radius:10px;padding:12px;margin-top:8px;">' +
      '<div style="font-size:14px;color:#042C53;font-weight:800;margin-bottom:2px;">Tu plan, paso a paso</div>' +
      '<div style="font-size:13px;color:#5F5E5A;margin-bottom:6px;">Mueve la barra azul y mira cuánto tendrás a cada edad:</div>' +
      maxxTimelineSVG(g, N) + slider +
      '<div id="maxx-resumen-edad" style="background:#F5F4F0;border-radius:8px;padding:10px;margin-top:8px;">' + maxxResumenEdadHTML(g.serie[N]) + '</div>' +
      maxxPasosHTML(d, g, r, ret) +
      maxxComparativoHTML(d, fondo, r, op) +
    '</div>';
  return '<div style="background:#fff;border-radius:10px;padding:12px;margin-bottom:10px;">' +
    '<div style="font-size:14px;color:#042C53;font-weight:800;margin-bottom:6px;">¿De dónde sale TU fondo?</div>' +
    '<div style="font-size:13px;color:#3D3B36;margin-bottom:6px;">Elige tu opción:</div>' +
    '<div style="display:flex;gap:6px;margin-bottom:8px;">' + pill('151', 'Art. 151') + pill('185', 'Art. 185') + pill('93', 'Art. 93') + '</div>' +
    '<div style="font-size:13px;color:#3D3B36;line-height:1.45;margin-bottom:10px;">' + nota + '</div>' +
    '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:14px;">' +
      '<svg viewBox="0 0 140 140" width="140" height="140" role="img" aria-label="De dónde sale tu fondo">' + aros + '</svg>' +
      '<div style="flex:1;min-width:190px;">' + leyenda + '</div>' +
    '</div>' +
    maxxTablaDeduccionHTML(g, d) +
    '<button type="button" id="maxx-toggle-plan" style="border:none;background:#042C53;border-radius:8px;padding:12px;width:100%;margin-top:12px;color:#fff;font-size:14px;font-weight:700;cursor:pointer;">' + (abierto ? 'Ocultar tu plan paso a paso ▲' : '📈 Ver tu plan paso a paso, con tus números ▼') + '</button>' +
    panel +
    '<div style="font-size:11px;color:#5F5E5A;line-height:1.4;margin-top:10px;text-align:left;">Estimaciones ilustrativas con la tarifa de ISR 2026 y tus datos; suponen que tu ingreso y tus aportaciones crecen con la inflación. No es asesoría fiscal: el impuesto definitivo se calcula en tu declaración anual, y los detalles del Bono y de los cargos los confirma tu asesor.</div>' +
  '</div>';
}

function maxxWireOpcion(d, fondo, r) {
  var cont = document.getElementById('maxx-bloque-opcion');
  if (!cont) return;
  var rerender = function() { cont.innerHTML = maxxBloqueOpcionHTML(d, fondo, r); maxxWireOpcion(d, fondo, r); };
  Array.prototype.forEach.call(cont.querySelectorAll('[data-opcion]'), function(b) {
    b.addEventListener('click', function() { window.maxxOpcion = b.getAttribute('data-opcion'); rerender(); });
  });
  var tog = document.getElementById('maxx-toggle-plan');
  if (tog) tog.addEventListener('click', function() { window.maxxPanelAbierto = !window.maxxPanelAbierto; rerender(); });
  window.maxxAcordeon = window.maxxAcordeon || {};
  Array.prototype.forEach.call(cont.querySelectorAll('[data-acordeon]'), function(b) {
    b.addEventListener('click', function() {
      var id = b.getAttribute('data-acordeon');
      window.maxxAcordeon[id] = !window.maxxAcordeon[id];
      rerender();
    });
  });
  var sl = document.getElementById('maxx-slider-edad');
  if (sl) {
    var g = maxxDesgloseFondo(d, fondo, window.maxxOpcion || '151', r);
    sl.addEventListener('input', function() {
      var t = parseInt(sl.value, 10), N = g.plazo;
      var L = MAXX_TL, x = L.X0 + (N > 0 ? t / N : 0) * (L.X1 - L.X0);
      var ln = document.getElementById('maxx-linea-edad');
      if (ln) { ln.setAttribute('x1', x); ln.setAttribute('x2', x); }
      var rs = document.getElementById('maxx-resumen-edad');
      if (rs) rs.innerHTML = maxxResumenEdadHTML(g.serie[t]);
    });
  }
}

// Aportación mínima mensual según plazo (hoy, en pesos de hoy).
function maxxMinimoAportacion(plazo) {
  return plazo <= 10 ? 3000 : 2000;
}

function maxxCorrerMotor(datos, config) {
  var inflacion = config.parametros_extra ? config.parametros_extra.inflacion : datos.inflacion;
  var tasaSolucion = datos.tasaSolucion;
  var tasaConservadora = 0.07;

  var edadActual = datos.edadActual;
  var edadRetiro = datos.edadRetiro;
  var edadInicioPensionTitular = Math.min(edadRetiro, 65);
  var esperanzaVida = maxxEsperanzaVida(datos.genero, edadRetiro);
  var edadFinVida = edadActual + 64;

  var plazoComprometido = maxxPlazoPlan(edadRetiro - edadActual);
  var costoAnualAplicado = maxxCostoAnualPorPlazo(plazoComprometido);
  var tasaSolucionNeta = tasaSolucion - costoAnualAplicado;

  var pensionTitularMensualBase = maxxCalcularPension({
    sueldoBruto: datos.tieneAfore === 'S' ? datos.sueldoBruto : 0,
    aniosCotizando: datos.aniosCotizando || 0,
    edadActual: edadActual, edadRetiro: edadInicioPensionTitular,
    genero: datos.genero, ley73: datos.ley73, inflacion: inflacion
  });
  if (datos.tieneAfore === 'N') pensionTitularMensualBase = 0;

  var edadActualConyuge = datos.conyugeEdadActual || null;
  var pensionConyugeMensualBase = 0;
  var edadInicioPensionConyuge = null;
  if (datos.conyugeApoya === 'S' && datos.conyugeAfore === 'S' && edadActualConyuge) {
    var edadInicioPensionConyugePropia = Math.min(65, 65);
    pensionConyugeMensualBase = maxxCalcularPension({
      sueldoBruto: datos.conyugeSueldo || 0,
      aniosCotizando: datos.conyugeAnios || 0,
      edadActual: edadActualConyuge, edadRetiro: edadInicioPensionConyugePropia,
      genero: datos.genero === 'H' ? 'M' : 'H',
      ley73: datos.conyugeLey73, inflacion: inflacion
    });
    var aniosParaQueConyugeCumpla65 = Math.max(0, 65 - edadActualConyuge);
    edadInicioPensionConyuge = edadActual + aniosParaQueConyugeCumpla65;
  }

  var ahorroInicial = 0; // El plan se evalúa solo con pensión y aportaciones: ahorros previos, casa y otras fuentes ya no entran al cálculo.
  var aportacionMensual = datos.capacidadAhorro || 0;
  // La aportación SIEMPRE sube cada año (cada febrero, con la inflación del año anterior) con la inflación elegida.
  var factorAportacion = 1 + inflacion;
  var montoDeseadoHoy = datos.montoDeseado || 0;

  var filas = [];
  var G = ahorroInicial;
  var M = 0;
  var solucionFondeadaTotal = 0;
  var gFondeadoEnCon = 0;

  var capitalAgotado = false;

  for (var t = 0; t <= 64; t++) {
    var edad = edadActual + t;
    var fase;
    if (edad < edadRetiro) fase = 'Acumulacion';
    else fase = 'Retiro';
    var dentroEsperanzaVida = edad < (edadRetiro + esperanzaVida);

    var gastoMensualNecesario = montoDeseadoHoy * Math.pow(1 + inflacion, t);

    var pensionTitularT = edad >= edadInicioPensionTitular
      ? pensionTitularMensualBase * Math.pow(1 + inflacion, Math.max(0, edad - edadInicioPensionTitular))
      : 0;
    var pensionConyugeT = (edadInicioPensionConyuge !== null && edad >= edadInicioPensionConyuge)
      ? pensionConyugeMensualBase * Math.pow(1 + inflacion, Math.max(0, edad - edadInicioPensionConyuge))
      : 0;
    var pensionMensualT = pensionTitularT + pensionConyugeT;

    var G_alLlegar = G, M_alLlegar = M;

    if (t === 0) {
      if (fase === 'Acumulacion') {
        M = aportacionMensual * 12;
        M_alLlegar = M;
      }
    } else if (fase === 'Acumulacion') {
      G = G * (1 + tasaConservadora);
      M = M * (1 + tasaSolucionNeta) + aportacionMensual * 12 * Math.pow(factorAportacion, t);
      G_alLlegar = G; M_alLlegar = M;
    } else if (fase === 'Retiro') {
      var remanenteMensual = Math.max(0, gastoMensualNecesario - pensionMensualT);
      var remanenteAnual = remanenteMensual * 12;
      var capacidadG = G * (1 + tasaConservadora);
      var capacidadM = M * (1 + tasaSolucionNeta);

      var nEsteAnio = Math.min(Math.max(0, remanenteAnual - capacidadG), capacidadM);
      var gEsteAnio = Math.min(remanenteAnual, capacidadG);

      G = Math.max(0, capacidadG - remanenteAnual);
      M = Math.max(0, capacidadM - nEsteAnio);

      if (dentroEsperanzaVida) {
        solucionFondeadaTotal += nEsteAnio;
        gFondeadoEnCon += gEsteAnio;
      }
    }

    var mostrarCapitalEsteRenglon = !capitalAgotado;

    if (!capitalAgotado && fase === 'Retiro' && (G + M) <= 0.01) {
      capitalAgotado = true;
    }

    var esRenglonDeTransicion = (fase === 'Retiro' && edad === edadRetiro);

    filas.push({
      t: t, edad: edad, fase: fase, dentroEsperanzaVida: dentroEsperanzaVida,
      ahorro: (fase === 'Acumulacion' || esRenglonDeTransicion) ? G_alLlegar : null,
      solucionMaxx: (fase === 'Acumulacion' || esRenglonDeTransicion) ? M_alLlegar : null,
      capitalCombinado: (fase === 'Retiro' && mostrarCapitalEsteRenglon) ? (esRenglonDeTransicion ? (G_alLlegar + M_alLlegar) : (G + M)) : null,
      pensionAnual: (pensionTitularT > 0 || pensionConyugeT > 0) ? pensionMensualT * 12 : null,
      montoDeseadoAnual: gastoMensualNecesario * 12,
      gastoMensualNecesario: gastoMensualNecesario,
      pensionMensual: pensionMensualT
    });
  }

  var necesidadTotal = 0, pensionFondeada = 0, ahorroFondeado = 0;
  var filasSinAportacion = [];
  var G2 = ahorroInicial;
  for (var t2 = 0; t2 <= 64; t2++) {
    var edad2 = edadActual + t2;
    var fase2 = edad2 < edadRetiro ? 'Acumulacion' : (edad2 < edadRetiro + esperanzaVida ? 'Retiro' : 'Posterior');
    if (t2 === 0) {
    } else if (fase2 === 'Acumulacion') {
      G2 = G2 * (1 + tasaConservadora);
    } else if (fase2 === 'Retiro') {
      var gastoT = montoDeseadoHoy * Math.pow(1 + inflacion, t2);
      var pensionTitularT2 = edad2 >= edadInicioPensionTitular
        ? pensionTitularMensualBase * Math.pow(1 + inflacion, Math.max(0, edad2 - edadInicioPensionTitular))
        : 0;
      var pensionConyugeT2 = (edadInicioPensionConyuge !== null && edad2 >= edadInicioPensionConyuge)
        ? pensionConyugeMensualBase * Math.pow(1 + inflacion, Math.max(0, edad2 - edadInicioPensionConyuge))
        : 0;
      var pensionT = pensionTitularT2 + pensionConyugeT2;
      var remanenteAnualT = Math.max(0, gastoT - pensionT) * 12;
      var capacidadG2 = G2 * (1 + tasaConservadora);
      var cubiertoPorG = Math.min(remanenteAnualT, capacidadG2);
      G2 = Math.max(0, capacidadG2 - remanenteAnualT);
      ahorroFondeado += cubiertoPorG;
    } else {
      G2 = G2 * (1 + tasaConservadora);
    }
  }

  filas.forEach(function(f) {
    if (f.fase === 'Retiro' && f.dentroEsperanzaVida) {
      necesidadTotal += f.montoDeseadoAnual;
      pensionFondeada += f.pensionAnual;
    }
  });

  var califSin = necesidadTotal > 0 ? Math.min(100, Math.round(100 * (pensionFondeada + ahorroFondeado) / necesidadTotal)) : 0;

  var califCon = necesidadTotal > 0 ? Math.min(100, Math.round(100 * (pensionFondeada + gFondeadoEnCon + solucionFondeadaTotal) / necesidadTotal)) : 0;

  return {
    filas: filas,
    califSin: califSin,
    califCon: califCon,
    necesidadTotal: necesidadTotal,
    pensionFondeada: pensionFondeada,
    ahorroFondeado: ahorroFondeado,
    solucionFondeada: solucionFondeadaTotal,
    pensionTitularMensual: pensionTitularMensualBase,
    pensionConyugeMensual: pensionConyugeMensualBase,
    esperanzaVida: esperanzaVida,
    edadRetiro: edadRetiro,
    edadInicioPensionTitular: edadInicioPensionTitular,
    edadInicioPensionConyuge: edadInicioPensionConyuge,
    plazoComprometido: plazoComprometido,
    costoAnualAplicado: costoAnualAplicado,
    tasaSolucionNeta: tasaSolucionNeta,
    tasaRealNetaCosto: ((1 + tasaSolucionNeta) / (1 + inflacion) - 1)
  };
}


// ============================================================
// MAXX — Generador de Gráfica SVG (sin librerías externas)
// Recibe el resultado de maxxCorrerMotor() y dibuja las 5 líneas
// ============================================================

var MAXX_COLORES_GRAFICA = {
  ahorro: '#042C53',
  solucionMaxx: '#EF9F27',
  capitalCombinado: '#639922',
  pensionAnual: '#042C53',
  montoDeseadoAnual: '#888780'
};

function maxxConstruirPaths(filas, campo, escalaX, escalaY) {
  var segmentos = [];
  var actual = [];
  filas.forEach(function(f) {
    var v = f[campo];
    if (v === null || v === undefined || isNaN(v)) {
      if (actual.length > 0) { segmentos.push(actual); actual = []; }
    } else {
      actual.push({ x: escalaX(f.edad), y: escalaY(v) });
    }
  });
  if (actual.length > 0) segmentos.push(actual);
  return segmentos;
}

function maxxPathD(puntos) {
  return puntos.map(function(p, i) {
    return (i === 0 ? 'M ' : 'L ') + p.x.toFixed(1) + ' ' + p.y.toFixed(1);
  }).join(' ');
}

function maxxGenerarSVGGrafica(filasCompletas, opciones) {
  opciones = opciones || {};
  var ancho = opciones.ancho || 800;
  var alto = opciones.alto || 380;
  var edadMaxima = opciones.edadMaxima || 90;
  var edadEsperanzaVida = opciones.edadEsperanzaVida || null;
  var edadRetiroMarca = opciones.edadRetiro || null;
  var margenIzq = 130, margenDer = 20, margenSup = 36, margenInf = 60;
  var areaAncho = ancho - margenIzq - margenDer;
  var areaAlto = alto - margenSup - margenInf;

  var filas = filasCompletas.filter(function(f) { return f.edad <= edadMaxima; });

  var edadMin = filas[0].edad;
  var edadMax = filas[filas.length - 1].edad;

  var maxY = 0;
  var campos = ['ahorro', 'solucionMaxx', 'capitalCombinado', 'pensionAnual', 'montoDeseadoAnual'];
  filas.forEach(function(f) {
    campos.forEach(function(c) {
      if (f[c] !== null && f[c] !== undefined && f[c] > maxY) maxY = f[c];
    });
  });
  if (maxY === 0) maxY = 1;
  maxY = maxY * 1.08;

  function maxxPasoLimpio(valorAprox) {
    var pasosLimpios = [10000, 25000, 50000, 100000, 200000, 250000, 500000, 1000000, 2000000, 2500000, 5000000, 10000000];
    for (var i = 0; i < pasosLimpios.length; i++) {
      if (pasosLimpios[i] >= valorAprox) return pasosLimpios[i];
    }
    return Math.ceil(valorAprox / 10000000) * 10000000;
  }
  var pasoY = maxxPasoLimpio(maxY / 7);
  var numLineasY = Math.ceil(maxY / pasoY);

  function escalaX(edad) {
    return margenIzq + ((edad - edadMin) / (edadMax - edadMin)) * areaAncho;
  }
  function escalaY(valor) {
    return margenSup + areaAlto - (valor / (pasoY * numLineasY)) * areaAlto;
  }

  var svg = '<svg viewBox="0 0 ' + ancho + ' ' + alto + '" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:auto;font-family:-apple-system,sans-serif;">';

  for (var i = 0; i <= numLineasY; i++) {
    var valor = pasoY * i;
    var y = escalaY(valor);
    svg += '<line x1="' + margenIzq + '" y1="' + y.toFixed(1) + '" x2="' + (ancho - margenDer) + '" y2="' + y.toFixed(1) + '" stroke="#C7C4B8" stroke-width="1.5"/>';
    svg += '<text x="' + (margenIzq - 10) + '" y="' + (y + 5).toFixed(1) + '" text-anchor="end" font-size="19" font-weight="600" fill="#3D3B36">$' + Math.round(valor).toLocaleString('es-MX') + '</text>';
  }
  svg += '<line x1="' + margenIzq + '" y1="' + margenSup + '" x2="' + margenIzq + '" y2="' + (alto - margenInf) + '" stroke="#8A8778" stroke-width="1.5"/>';
  svg += '<line x1="' + margenIzq + '" y1="' + (alto - margenInf) + '" x2="' + (ancho - margenDer) + '" y2="' + (alto - margenInf) + '" stroke="#8A8778" stroke-width="1.5"/>';

  if (edadRetiroMarca !== null && edadRetiroMarca >= edadMin && edadRetiroMarca <= edadMax) {
    var xRet = escalaX(edadRetiroMarca);
    svg += '<line x1="' + xRet.toFixed(1) + '" y1="' + margenSup + '" x2="' + xRet.toFixed(1) + '" y2="' + (alto - margenInf) + '" stroke="#042C53" stroke-width="2" stroke-dasharray="5,4" opacity="0.75"/>';
    svg += '<text x="' + xRet.toFixed(1) + '" y="' + (alto - margenInf + 34) + '" text-anchor="middle" font-size="22" fill="#042C53" font-weight="700">Tu retiro: ' + Math.round(edadRetiroMarca) + ' años</text>';
  }

  if (edadEsperanzaVida !== null && edadEsperanzaVida >= edadMin && edadEsperanzaVida <= edadMax) {
    var xEsp = escalaX(edadEsperanzaVida);
    svg += '<line x1="' + xEsp.toFixed(1) + '" y1="' + margenSup + '" x2="' + xEsp.toFixed(1) + '" y2="' + (alto - margenInf) + '" stroke="#042C53" stroke-width="2" stroke-dasharray="5,4" opacity="0.75"/>';
    svg += '<text x="' + xEsp.toFixed(1) + '" y="' + (margenSup - 8) + '" text-anchor="middle" font-size="22" fill="#042C53" font-weight="700">Esperanza de vida: ' + Math.round(edadEsperanzaVida) + ' años</text>';
  }

  filas.forEach(function(f) {
    if (f.edad % 5 === 0) {
      var x = escalaX(f.edad);
      svg += '<text x="' + x.toFixed(1) + '" y="' + (alto - margenInf + 18) + '" text-anchor="middle" font-size="17" font-weight="600" fill="#3D3B36">' + f.edad + '</text>';
    }
  });

  var ordenDibujo = [
    { campo: 'montoDeseadoAnual', color: MAXX_COLORES_GRAFICA.montoDeseadoAnual, dash: '3,4', ancho: 3 },
    { campo: 'pensionAnual', color: MAXX_COLORES_GRAFICA.pensionAnual, dash: '8,4', ancho: 4.5 },
    { campo: 'ahorro', color: MAXX_COLORES_GRAFICA.ahorro, dash: null, ancho: 6 },
    { campo: 'solucionMaxx', color: MAXX_COLORES_GRAFICA.solucionMaxx, dash: null, ancho: 6 },
    { campo: 'capitalCombinado', color: MAXX_COLORES_GRAFICA.capitalCombinado, dash: null, ancho: 6 }
  ];

  ordenDibujo.forEach(function(serie) {
    var segmentos = maxxConstruirPaths(filas, serie.campo, escalaX, escalaY);
    segmentos.forEach(function(seg) {
      if (seg.length < 2) return;
      var d = maxxPathD(seg);
      svg += '<path d="' + d + '" fill="none" stroke="' + serie.color + '" stroke-width="' + serie.ancho + '"' +
        (serie.dash ? ' stroke-dasharray="' + serie.dash + '"' : '') + ' stroke-linecap="round" stroke-linejoin="round"/>';
    });
  });

  svg += '</svg>';
  return svg;
}

function maxxGenerarLeyendaHTML() {
  var items = [
    { color: MAXX_COLORES_GRAFICA.ahorro, texto: 'Ahorro (acumulación)' },
    { color: MAXX_COLORES_GRAFICA.solucionMaxx, texto: 'Solución propuesta por MAXX (acumulación)' },
    { color: MAXX_COLORES_GRAFICA.capitalCombinado, texto: 'Capital combinado (retiro)' },
    { color: MAXX_COLORES_GRAFICA.pensionAnual, texto: 'Pensión anual (retiro)', dash: true },
    { color: MAXX_COLORES_GRAFICA.montoDeseadoAnual, texto: 'Monto deseado anual', dash: true }
  ];
  return items.map(function(it) {
    return '<div style="display:flex;align-items:center;gap:6px;">' +
      '<div style="width:14px;height:3px;background:' + it.color + ';' + (it.dash ? 'border-top:2px dashed ' + it.color + ';background:none;' : '') + '"></div>' +
      '<span style="font-size:12px;color:#5F5E5A;">' + it.texto + '</span></div>';
  }).join('');
}

  // ===== FIN MOTOR =====

  // ===== CONFIG GOOGLE SHEETS (fusionado) =====
// ============================================================
// MAXX — Cargador de configuración externa (Google Sheets publicado como CSV)
// Si la hoja no responde o falla, usa estos valores de reserva
// para que la herramienta NUNCA se rompa.
// ============================================================

var MAXX_CONFIG_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vS3ISAY_C5IHfWHk0hALRhGbISy63ix6NJGbW7AF8iEPdw8baD8lx_DudKVq7_x1c10WWDwv-pJ2pw5/pub?output=csv';

var MAXX_CONFIG_RESERVA = {
  parametros: {
    uma_diaria: 113.14,
    salario_minimo_diario: 278.80,
    pmg_ley73: 10636.53,
    pmg_ley97: 6600,
    descuento_salarial_bloque: 0.0667,
    semanas_min_ley97_2026: 875
  },
  inflacion: {
    1996:0.2770,1997:0.1572,1998:0.1861,1999:0.1232,2000:0.0896,
    2001:0.0440,2002:0.0570,2003:0.0398,2004:0.0519,2005:0.0333,
    2006:0.0405,2007:0.0376,2008:0.0653,2009:0.0357,2010:0.0440,
    2011:0.0382,2012:0.0357,2013:0.0397,2014:0.0408,2015:0.0213,
    2016:0.0336,2017:0.0677,2018:0.0483,2019:0.0283,2020:0.0315,
    2021:0.0736,2022:0.0782,2023:0.0466,2024:0.0421,2025:0.0369
  },
  sp500: {
    '5anios_nominal':0.1443, '5anios_inflacion':0.0554,
    '10anios_nominal':0.1482, '10anios_inflacion':0.0485,
    '15anios_nominal':0.1407, '15anios_inflacion':0.0441,
    '20anios_nominal':0.1100, '20anios_inflacion':0.0442,
    '25anios_nominal':0.0882, '25anios_inflacion':0.0444,
    '30anios_nominal':0.1040, '30anios_inflacion':0.0636
  }
};

function maxxParsearCSVConfig(texto) {
  var config = { parametros: {}, inflacion: {}, sp500: {} };
  var lineas = texto.trim().split('\n');
  for (var i = 1; i < lineas.length; i++) {
    var partes = lineas[i].split(',');
    if (partes.length < 3) continue;
    var tipo = partes[0].trim();
    var clave = partes[1].trim();
    var valor = parseFloat(partes[2].trim());
    if (isNaN(valor)) continue;

    if (tipo === 'parametro') {
      if (clave.slice(-4) === '_pct') {
        config.parametros[clave.slice(0, -4)] = valor / 100;
      } else {
        config.parametros[clave] = valor;
      }
    }
    else if (tipo === 'inflacion') config.inflacion[clave] = valor;
    else if (tipo === 'inflacion_pct') config.inflacion[clave] = valor / 100;
    else if (tipo === 'sp500') config.sp500[clave] = valor;
    else if (tipo === 'sp500_pct') config.sp500[clave] = valor / 100;
  }
  return config;
}

function maxxFusionarConfig(reserva, remoto) {
  var resultado = JSON.parse(JSON.stringify(reserva));
  if (!remoto) return resultado;
  Object.assign(resultado.parametros, remoto.parametros || {});
  Object.assign(resultado.inflacion, remoto.inflacion || {});
  Object.assign(resultado.sp500, remoto.sp500 || {});
  return resultado;
}

function maxxCargarConfig(url, timeoutMs) {
  timeoutMs = timeoutMs || 5000;
  if (!url) {
    return Promise.resolve({ config: MAXX_CONFIG_RESERVA, fuente: 'reserva (sin URL configurada)' });
  }
  var timeoutPromise = new Promise(function(resolve) {
    setTimeout(function() { resolve(null); }, timeoutMs);
  });
  var fetchPromise = (typeof fetch !== 'undefined' ? fetch(url) : Promise.reject('sin fetch'))
    .then(function(resp) { return resp.text(); })
    .then(function(texto) { return maxxParsearCSVConfig(texto); })
    .catch(function() { return null; });

  return Promise.race([fetchPromise, timeoutPromise]).then(function(remoto) {
    if (remoto && Object.keys(remoto.parametros).length > 0) {
      return { config: maxxFusionarConfig(MAXX_CONFIG_RESERVA, remoto), fuente: 'Google Sheets (en vivo)' };
    }
    return { config: MAXX_CONFIG_RESERVA, fuente: 'reserva (no se pudo leer la hoja)' };
  });
}

  // ===== FIN CONFIG =====

  window.maxxData = window.maxxData || {};

  var MAXX_SABIAS_QUE = {
    esperanza: '',
    inflacion: 'En México ha habido años con más de 15% de inflación (1996-1998). Por eso es mejor ser conservador al proyectar — nunca asumir menos de 4% anual.',
    sp500: 'El S&P 500 es una excelente opción para hacer crecer tu dinero: incluso después de descontar la inflación, sigue dando rendimientos reales atractivos, año tras año. Por eso, la solución que MAXX te presentará en tu Cita usa esa misma estrategia de inversión — para que tu dinero realmente crezca, no solo en papel.',
    salario: 'En México, los sueldos casi no suben más rápido que la inflación — casi no te queda más dinero real cada año, aunque te suban el sueldo. Por eso, "ya ganaré más después" no es, por sí solo, un plan de retiro.',
    semanas: 'Si no completas las semanas mínimas que pide el IMSS (875 en 2026), podrías quedarte SIN el respaldo de la Pensión Garantizada. Existen formas legales de seguir sumando semanas, como la Continuación Voluntaria del IMSS. Lo revisamos en tu cita.',
    proyeccion: '<strong>Esto es una simulación, no una promesa ni una garantía.</strong><br><br>Los números que ves son <strong>estimaciones</strong> hechas con los datos que capturaste y con supuestos (inflación, tasa de interés, tarifa de impuestos 2026, que tu ingreso y tus aportaciones suben con la inflación). La realidad puede salir <strong>mejor o peor</strong>. Por ejemplo:<br><br>• <strong>Los rendimientos no están garantizados.</strong> Dependen de los mercados: pueden ser menores (o mayores) que la tasa que usamos y, en algunos periodos, incluso negativos.<br>• <strong>La inflación real</strong> puede ser distinta a la que suponemos.<br>• <strong>Las leyes cambian:</strong> tarifas de impuestos, UMA, topes de deducción y reglas de retiro pueden modificarse.<br>• <strong>Los cargos, el Bono y las condiciones</strong> del plan son los que establezca tu contrato y las Condiciones Generales de la aseguradora; si hay diferencia con esta simulación, manda el contrato.<br>• <strong>Tu vida puede cambiar:</strong> ingresos, aportaciones, retiros o cancelación anticipada modifican el resultado.<br>• <strong>Los impuestos</strong> aquí son un cálculo aproximado, no asesoría fiscal; el definitivo se determina en tu declaración anual.<br><br>Úsala para entender el <strong>orden de magnitud</strong> y tomar mejores decisiones. En tu Cita, tu asesor te explicará las condiciones reales antes de que decidas cualquier cosa.',
    costo: 'Entre más largo el plazo que eliges para tu plan, más baja tu tasa de costo anual promedio — porque los cargos fijos y trimestrales pesan menos, proporcionalmente, entre más tiempo y más crece tu saldo.',
    transparencia: '<strong>MAXX SIEMPRE te muestra la verdad completa.</strong><br><br>Este cálculo ya incluye:<br>a) el <strong>costo real</strong> de tu plan,<br>b) tu <strong>pensión IMSS/AFORE</strong> (cuando aplica).<br><br>Otras cotizaciones NO restan costos, y muchas ni siquiera calculan tu pensión.<br><br><strong>Por eso, si comparas cifras, MAXX puede verse con un monto menor</strong> — pero es el único número en el que puedes confiar de verdad.'
  };

  function maxxTextoEsperanza() {
    var genero = window.maxxData.genero || 'H';
    var retiro = window.maxxData.edadRetiro || 65;
    var baseAnios = genero === 'H' ? 15.7 : 20.2;
    var incremento = (65 - retiro) * 0.95;
    var aniosRestantes = Math.max(1, Math.round((baseAnios + incremento) * 10) / 10);
    var edadFinal = Math.round(retiro + aniosRestantes);
    var generoTexto = genero === 'H' ? 'hombre' : 'mujer';

    return 'Como ' + generoTexto + ' que se retira a los ' + retiro + ' años, tu esperanza de vida es de aproximadamente ' + aniosRestantes + ' años más: tu dinero necesita alcanzarte hasta cerca de los <strong>' + edadFinal + ' años</strong>.<br><br>' +
      'Para dar una idea: en México, un hombre de 65 años vive en promedio 15.7 años más (hasta los ~81), y una mujer 20.2 años más (hasta los ~85). Y cada generación vive más, así que mejor planea con margen de sobra, no al límite.';
  }

  function maxxProyeccionHTML() {
    return '<div id="maxx-sq-zona-proyeccion" style="margin:14px 0 16px;">' +
      '<button type="button" id="maxx-sq-toggle-proyeccion" style="display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;box-sizing:border-box;border:2px solid #C0392B;background:#FDE8E8;border-radius:10px;padding:12px 14px;color:#7A1F14;font-size:15px;font-weight:800;cursor:pointer;text-align:left;white-space:nowrap;"><span>⚠️ Esto es una proyección</span><span style="font-size:13px;">Léeme ▼</span></button>' +
      '<div id="maxx-sq-body-proyeccion" style="display:none;background:#FFF5F5;border:1px solid #E8B4AE;border-radius:10px;padding:12px 14px;font-size:13px;color:#042C53;line-height:1.5;margin-top:6px;">' + MAXX_SABIAS_QUE.proyeccion + '</div>' +
      '</div>';
  }

  function maxxActualizarSabiasQueEsperanza() {
    var body = document.getElementById('maxx-sq-body-esperanza');
    if (body) body.innerHTML = maxxTextoEsperanza();
  }

  function maxxSabiasQueHTML(id, resumen, marginTop) {
    return '<div id="maxx-sq-zona-' + id + '" style="margin-top:' + (marginTop || 10) + 'px;">' +
      '<button type="button" id="maxx-sq-toggle-' + id + '" style="border:none;background:#FAEEDA;border-radius:8px;padding:8px 10px;width:100%;text-align:left;color:#042C53;font-size:12px;font-weight:600;cursor:pointer;">💡 ¿Sabías que...? ' + resumen + '</button>' +
      '<div id="maxx-sq-body-' + id + '" style="display:none;background:#FCEBD9;border-radius:8px;padding:8px 10px;font-size:12px;color:#042C53;line-height:1.4;margin-top:4px;">' + (id === 'esperanza' ? maxxTextoEsperanza() : MAXX_SABIAS_QUE[id]) + '</div>' +
      '</div>';
  }

  function maxxWireSabiasQue(id) {
    var toggle = document.getElementById('maxx-sq-toggle-' + id);
    var zona = document.getElementById('maxx-sq-zona-' + id);
    var body = document.getElementById('maxx-sq-body-' + id);
    if (!toggle || !zona || !body) return;
    toggle.addEventListener('click', function() {
      body.style.display = body.style.display === 'none' ? 'block' : 'none';
    });
    zona.addEventListener('mouseleave', function() {
      body.style.display = 'none';
    });
  }

  function paint(panelId, unlocked) {
    var el = document.getElementById(panelId);
    el.className = 'maxx-panel ' + (unlocked ? 'maxx-unlocked' : 'maxx-locked');
  }

  // ---------- PANEL 1: Seccion I ----------
  function renderPanel1() {
    var el = document.getElementById('maxx-panel-1');
    el.innerHTML =
      '<div style="font-size:15px;color:#042C53;font-weight:700;margin-bottom:8px;letter-spacing:0.5px;">SECCIÓN I · TU LIBERTAD ECONÓMICA</div>' +
      '<div style="display:flex;gap:8px;margin-bottom:8px;">' +
        '<div style="flex:1;"><div class="maxx-field-label" style="color:#042C53;">Edad actual</div>' +
          '<input class="maxx-input" type="number" id="maxx-edad" placeholder="Ej. 45" min="18" max="80"></div>' +
        '<div style="flex:1;"><div class="maxx-field-label" style="color:#042C53;">Género</div>' +
          '<div style="display:flex;gap:5px;">' +
            '<button type="button" id="maxx-genero-h" style="flex:1;padding:8px;border-radius:8px;border:1.5px solid #042C53;background:#042C53;color:#fff;font-size:12px;cursor:pointer;">H</button>' +
            '<button type="button" id="maxx-genero-m" style="flex:1;padding:8px;border-radius:8px;border:1.5px solid #D3D1C7;background:#fff;color:#5F5E5A;font-size:12px;cursor:pointer;">M</button>' +
          '</div></div>' +
      '</div>' +
      '<div style="margin-bottom:8px;">' +
        '<div class="maxx-field-label" style="color:#042C53;">¿A qué edad te retiras? <span id="maxx-retiro-out" style="color:#378ADD;font-size:17px;font-weight:800;">65 años</span></div>' +
        '<input type="range" id="maxx-retiro" min="60" max="75" value="65" step="1" style="width:100%;accent-color:#EF9F27;">' +
        '<div id="maxx-anios-restantes-out" style="font-size:12px;color:#042C53;font-weight:600;margin-top:4px;"></div>' +
        '<div id="maxx-retiro-warn" style="font-size:12px;color:#042C53;margin-top:3px;display:none;"></div>' +
      '</div>' +
      '<div style="margin-bottom:7px;">' +
        '<div class="maxx-field-label" style="color:#042C53;">Monto mensual que deseas para tranquilidad en TU Retiro</div>' +
        '<input class="maxx-input" type="text" id="maxx-monto-deseado" placeholder="$ 30,000">' +
      '</div>';

    document.getElementById('maxx-genero-h').onclick = function() { maxxSetGenero('H'); };
    document.getElementById('maxx-genero-m').onclick = function() { maxxSetGenero('M'); };
    document.getElementById('maxx-edad').addEventListener('input', function() {
      window.maxxData.edadActual = parseInt(this.value, 10) || 0;
      maxxCheckSeccion1();
    });
    var slider = document.getElementById('maxx-retiro');
    slider.addEventListener('input', function() {
      document.getElementById('maxx-retiro-out').textContent = this.value + ' años';
      window.maxxData.edadRetiro = parseInt(this.value, 10);
      maxxCheckSeccion1();
      maxxActualizarSabiasQueEsperanza();
    });
    window.maxxData.edadRetiro = window.maxxData.edadRetiro || 65;
    document.getElementById('maxx-monto-deseado').addEventListener('input', function() {
      var raw = this.value.replace(/[^0-9]/g, '');
      var num = parseInt(raw, 10) || 0;
      window.maxxData.montoDeseado = num;
      this.value = num ? ('$' + num.toLocaleString('es-MX')) : '';
      maxxCheckSeccion1();
    });
    window.maxxData.genero = window.maxxData.genero || 'H';
  }

  window.maxxSetGenero = function(g) {
    window.maxxData.genero = g;
    var h = document.getElementById('maxx-genero-h');
    var m = document.getElementById('maxx-genero-m');
    if (g === 'H') {
      h.style.background = '#042C53'; h.style.color = '#fff'; h.style.borderColor = '#042C53';
      m.style.background = '#fff'; m.style.color = '#5F5E5A'; m.style.borderColor = '#D3D1C7';
    } else {
      m.style.background = '#042C53'; m.style.color = '#fff'; m.style.borderColor = '#042C53';
      h.style.background = '#fff'; h.style.color = '#5F5E5A'; h.style.borderColor = '#D3D1C7';
    }
    maxxActualizarSabiasQueEsperanza();
    if (window.maxxData.seccion3Valida) { maxxRenderizarResultados(); }
  };

  window.maxxCheckSeccion1 = function() {
    var edad = window.maxxData.edadActual;
    var retiro = window.maxxData.edadRetiro;
    var monto = window.maxxData.montoDeseado;
    var warn = document.getElementById('maxx-retiro-warn');
    var aniosOut = document.getElementById('maxx-anios-restantes-out');
    var valido = true;
    var msg = '';

    if (retiro - (edad || 0) < 10 && edad) {
      msg = '⚠ Mínimo 10 años de plazo — ajusta tu edad de retiro.';
      valido = false;
    } else if (edad >= 60 && (retiro - edad) > 10) {
      msg = '⚠ Para 60+ años, el plazo máximo es 10 años.';
      valido = false;
    }
    if (warn) {
      warn.style.display = msg ? 'block' : 'none';
      warn.textContent = msg;
    }
    if (aniosOut) {
      if (edad > 0 && retiro > edad) {
        aniosOut.textContent = '📅 Te quedan ' + (retiro - edad) + ' años para ahorrar, a partir de este año.';
      } else {
        aniosOut.textContent = '';
      }
    }

    var completo = edad >= 18 && valido && monto > 0;
    window.maxxData.seccion1Valida = completo;
    paint('maxx-panel-2', completo);
    renderPanelEsencial(completo);
    if (window.maxxData.seccion3Valida) { maxxRenderizarResultados(); }
  };

  // ---------- PANEL 2: Seccion II (Indicadores) ----------
  var MAXX_INFLACION_MIN = 0.04;
  var MAXX_TASA_MIN = 0.0882;
  window.maxxData.inflacion = window.maxxData.inflacion || 0.041; // promedio de 2023 (4.66), 2024 (4.21), 2025 (3.69) y estimado 2026 (3.85) = 4.10%
  window.maxxData.tasaSolucion = window.maxxData.tasaSolucion || 0.12; // 12% -- punto de partida conservador-defendible (mediana historica S&P500 rolling ~10%, ver conversacion 6-ago-2026), ajustable en vivo hasta 14.82%+ con datos reales de la ultima decada

  function renderPanelIndicadores(unlocked) {
    var el = document.getElementById('maxx-panel-indicadores');
    var lockIcon = unlocked ? '' : '🔒 ';
    var titleColor = unlocked ? '#042C53' : '#5F5E5A';

    if (!unlocked) {
      el.innerHTML =
        '<div style="font-size:15px;color:' + titleColor + ';font-weight:700;margin-bottom:8px;letter-spacing:0.5px;">' + lockIcon + 'Indicadores Financieros</div>' +
        '<div style="font-size:12px;color:#a8a69d;">Inflación, Tasa de la Solución propuesta por MAXX y Tasa Real</div>';
      return;
    }

    var real = ((1 + window.maxxData.tasaSolucion) / (1 + window.maxxData.inflacion) - 1);
    var plazoIndicadores = maxxPlazoPlan((window.maxxData.edadRetiro || 65) - (window.maxxData.edadActual || 0));
    var costoIndicadores = maxxCostoAnualPorPlazo(plazoIndicadores);
    var tasaNetaCostoIndicadores = window.maxxData.tasaSolucion - costoIndicadores;
    var realNetaCostoIndicadores = ((1 + tasaNetaCostoIndicadores) / (1 + window.maxxData.inflacion) - 1);

    el.innerHTML =
      '<div style="font-size:15px;color:#042C53;font-weight:700;margin-bottom:8px;letter-spacing:0.5px;">Indicadores Financieros</div>' +
      '<div style="font-size:12px;color:#5F5E5A;margin-bottom:8px;line-height:1.4;">Estas tasas vienen de datos históricos públicos (INEGI, S&P 500). Puedes ajustarlas, con un piso conservador.</div>' +

      '<div style="margin-bottom:9px;">' +
        '<div style="font-size:12px;color:#042C53;font-weight:600;margin-bottom:4px;">Inflación anual <span id="maxx-inflacion-out" style="color:#378ADD;font-size:17px;font-weight:800;">' + (window.maxxData.inflacion*100).toFixed(2) + '%</span></div>' +
        '<input type="range" id="maxx-inflacion" min="4" max="12" step="0.05" value="' + (window.maxxData.inflacion*100) + '" style="width:100%;accent-color:#EF9F27;">' +
        '<div style="font-size:12px;color:#5F5E5A;margin-top:3px;">Piso: 4% (no se puede bajar más)</div>' +
        '<div id="maxx-zona-inflacion">' +
        '<button type="button" id="maxx-toggle-tabla-inflacion" style="border:none;background:transparent;color:#0563C1;font-size:12px;font-weight:600;cursor:pointer;padding:4px 0;text-decoration:underline;">Ver tabla histórica de inflación (1996-2025) →</button>' +
        '<div id="maxx-tabla-inflacion" style="display:none;max-height:180px;overflow-y:auto;background:#fff;border-radius:8px;padding:8px;margin-top:4px;font-size:12px;"></div>' +
        '</div>' +
        maxxSabiasQueHTML('inflacion', '¿Qué tan alta ha sido la inflación en México?', 8) +
      '</div>' +

      '<div style="margin-bottom:9px;">' +
        '<div style="font-size:12px;color:#042C53;font-weight:600;margin-bottom:4px;">Rendimiento — Solución propuesta por MAXX <span id="maxx-tasa-out" style="color:#378ADD;font-size:17px;font-weight:800;">' + (window.maxxData.tasaSolucion*100).toFixed(2) + '%</span></div>' +
        '<input type="range" id="maxx-tasa" min="8.82" max="20" step="0.05" value="' + (window.maxxData.tasaSolucion*100) + '" style="width:100%;accent-color:#EF9F27;">' +
        '<div style="font-size:12px;color:#5F5E5A;margin-top:3px;">Piso: 8.82% (mínimo histórico, 25 años)</div>' +
        '<div id="maxx-zona-sp">' +
        '<button type="button" id="maxx-toggle-tabla-sp" style="border:none;background:transparent;color:#0563C1;font-size:12px;font-weight:600;cursor:pointer;padding:4px 0;text-decoration:underline;">Ver tabla histórica S&P 500 (5-30 años) →</button>' +
        '<div id="maxx-tabla-sp" style="display:none;background:#fff;border-radius:8px;padding:8px;margin-top:4px;font-size:12px;"></div>' +
        '</div>' +
        maxxSabiasQueHTML('sp500', '¿El S&P 500 rinde lo que ves en la tabla?', 8) +
      '</div>' +

      '<div style="background:#fff;border-radius:8px;padding:12px;">' +
        '<div style="font-size:11px;color:#5F5E5A;font-weight:600;margin-bottom:8px;">De la tasa bruta a tu tasa 100% real:</div>' +
        '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:4px;">' +
          '<div style="text-align:center;flex:1;min-width:70px;">' +
            '<div style="font-size:10px;color:#5F5E5A;">Bruta</div>' +
            '<div id="maxx-bruta-out" style="font-size:15px;font-weight:800;color:#3D3B36;">' + (window.maxxData.tasaSolucion*100).toFixed(2) + '%</div>' +
          '</div>' +
          '<div style="color:#a8a69d;font-size:14px;">−</div>' +
          '<div style="text-align:center;flex:1;min-width:70px;">' +
            '<div style="font-size:10px;color:#5F5E5A;">Costo</div>' +
            '<div style="font-size:15px;font-weight:800;color:#C0392B;">' + (costoIndicadores*100).toFixed(2) + '%</div>' +
          '</div>' +
          '<div style="color:#a8a69d;font-size:14px;">=</div>' +
          '<div style="text-align:center;flex:1;min-width:80px;">' +
            '<div style="font-size:10px;color:#5F5E5A;">Nominal neta</div>' +
            '<div id="maxx-nominalneta-out" style="font-size:15px;font-weight:800;color:#3D3B36;">' + (tasaNetaCostoIndicadores*100).toFixed(2) + '%</div>' +
          '</div>' +
          '<div style="color:#a8a69d;font-size:14px;">−</div>' +
          '<div style="text-align:center;flex:1;min-width:80px;">' +
            '<div style="font-size:10px;color:#5F5E5A;">Inflación</div>' +
            '<div id="maxx-inflacioncascada-out" style="font-size:15px;font-weight:800;color:#C0392B;">' + (window.maxxData.inflacion*100).toFixed(2) + '%</div>' +
          '</div>' +
          '<div style="color:#a8a69d;font-size:14px;">=</div>' +
          '<div style="text-align:center;flex:1;min-width:90px;">' +
            '<div style="font-size:10px;color:#042C53;font-weight:700;">Tasa Real Neta</div>' +
            '<div id="maxx-realneto-out" style="font-size:19px;font-weight:800;color:#3B6D11;">' + (realNetaCostoIndicadores*100).toFixed(2) + '%</div>' +
          '</div>' +
        '</div>' +
        '<div style="font-size:10.5px;color:#5F5E5A;margin-top:8px;line-height:1.3;">Esta última es la cifra 100% transparente: ya sin costo, ya sin inflación — lo que TU dinero realmente crece en poder de compra.</div>' +
      '</div>';

    document.getElementById('maxx-inflacion').addEventListener('input', function() {
      window.maxxData.inflacion = parseFloat(this.value) / 100;
      document.getElementById('maxx-inflacion-out').textContent = parseFloat(this.value).toFixed(2) + '%';
      maxxActualizarTasaReal();
      if (document.getElementById('maxx-tabla-inflacion').style.display !== 'none') maxxPintarTablaInflacion();
      if (window.maxxData.seccion3Valida) { maxxRenderizarResultados(); }
    });
    document.getElementById('maxx-tasa').addEventListener('input', function() {
      window.maxxData.tasaSolucion = parseFloat(this.value) / 100;
      document.getElementById('maxx-tasa-out').textContent = parseFloat(this.value).toFixed(2) + '%';
      maxxActualizarTasaReal();
      if (document.getElementById('maxx-tabla-sp').style.display !== 'none') maxxPintarTablaSP();
      if (window.maxxData.seccion3Valida) { maxxRenderizarResultados(); }
    });

    document.getElementById('maxx-toggle-tabla-inflacion').addEventListener('click', function() {
      var div = document.getElementById('maxx-tabla-inflacion');
      var abrir = div.style.display === 'none';
      div.style.display = abrir ? 'block' : 'none';
      this.textContent = abrir ? 'Ocultar tabla de inflación ↑' : 'Ver tabla histórica de inflación (1996-2025) →';
      if (abrir) maxxPintarTablaInflacion();
    });
    document.getElementById('maxx-toggle-tabla-sp').addEventListener('click', function() {
      var div = document.getElementById('maxx-tabla-sp');
      var abrir = div.style.display === 'none';
      div.style.display = abrir ? 'block' : 'none';
      this.textContent = abrir ? 'Ocultar tabla S&P 500 ↑' : 'Ver tabla histórica S&P 500 (5-30 años) →';
      if (abrir) maxxPintarTablaSP();
    });

    document.getElementById('maxx-zona-inflacion').addEventListener('mouseleave', function() {
      var div = document.getElementById('maxx-tabla-inflacion');
      div.style.display = 'none';
      document.getElementById('maxx-toggle-tabla-inflacion').textContent = 'Ver tabla histórica de inflación (1996-2025) →';
    });
    document.getElementById('maxx-zona-sp').addEventListener('mouseleave', function() {
      var div = document.getElementById('maxx-tabla-sp');
      div.style.display = 'none';
      document.getElementById('maxx-toggle-tabla-sp').textContent = 'Ver tabla histórica S&P 500 (5-30 años) →';
    });

    maxxWireSabiasQue('inflacion');
    maxxWireSabiasQue('sp500');
  }

  var MAXX_TABLA_INFLACION = [
    [1996,0.2770],[1997,0.1572],[1998,0.1861],[1999,0.1232],[2000,0.0896],
    [2001,0.0440],[2002,0.0570],[2003,0.0398],[2004,0.0519],[2005,0.0333],
    [2006,0.0405],[2007,0.0376],[2008,0.0653],[2009,0.0357],[2010,0.0440],
    [2011,0.0382],[2012,0.0357],[2013,0.0397],[2014,0.0408],[2015,0.0213],
    [2016,0.0336],[2017,0.0677],[2018,0.0483],[2019,0.0283],[2020,0.0315],
    [2021,0.0736],[2022,0.0782],[2023,0.0466],[2024,0.0421],[2025,0.0369]
  ];

  window.maxxPintarTablaInflacion = function() {
    var actual = window.maxxData.inflacion;
    var html = '<table style="width:100%;border-collapse:collapse;">' +
      '<tr style="font-weight:700;color:#042C53;"><td>Año</td><td style="text-align:right;">Inflación</td></tr>';
    MAXX_TABLA_INFLACION.forEach(function(row) {
      var esCercano = Math.abs(row[1] - actual) < 0.003;
      html += '<tr style="' + (esCercano ? 'background:#EAF3DE;font-weight:700;color:#3B6D11;' : 'color:#5F5E5A;') + '">' +
        '<td>' + row[0] + '</td><td style="text-align:right;">' + (row[1]*100).toFixed(2) + '%' + (esCercano ? ' ◄ cerca de tu valor' : '') + '</td></tr>';
    });
    html += '</table>' +
      '<div style="font-size:12px;color:#888780;margin-top:6px;">Fuente: INEGI/Banxico, boletines oficiales de INPC.</div>';
    document.getElementById('maxx-tabla-inflacion').innerHTML = html;
  };

  var MAXX_TABLA_SP = [
    ['5 años', 0.1443, 0.0554], ['10 años', 0.1482, 0.0485], ['15 años', 0.1407, 0.0441],
    ['20 años', 0.1100, 0.0442], ['25 años', 0.0882, 0.0444], ['30 años', 0.1040, 0.0636]
  ];

  window.maxxPintarTablaSP = function() {
    var actual = window.maxxData.tasaSolucion;
    var html = '<table style="width:100%;border-collapse:collapse;">' +
      '<tr style="font-weight:700;color:#042C53;"><td>Periodo</td><td style="text-align:right;">Nominal</td><td style="text-align:right;">Real</td></tr>';
    MAXX_TABLA_SP.forEach(function(row) {
      var nominal = row[1], inflacionPeriodo = row[2];
      var real = ((1+nominal)/(1+inflacionPeriodo)-1);
      var esActual = Math.abs(nominal - actual) < 0.003;
      html += '<tr style="' + (esActual ? 'background:#EAF3DE;font-weight:700;color:#3B6D11;' : 'color:#5F5E5A;') + '">' +
        '<td>' + row[0] + '</td><td style="text-align:right;">' + (nominal*100).toFixed(2) + '%</td>' +
        '<td style="text-align:right;">' + (real*100).toFixed(2) + '%' + (esActual ? ' ◄ TASA ACTUAL' : '') + '</td></tr>';
    });
    html += '</table>' +
      '<div style="font-size:12px;color:#888780;margin-top:6px;">Fuente: Wikipedia S&P 500 (Annualized Return) + Fidelity. Cada renglón es lo que ganó alguien que invirtió HACE ese número de años — no es una proyección.</div>';
    document.getElementById('maxx-tabla-sp').innerHTML = html;
  };

  window.maxxActualizarTasaReal = function() {
    var plazoIndicadores = maxxPlazoPlan((window.maxxData.edadRetiro || 65) - (window.maxxData.edadActual || 0));
    var costoIndicadores = maxxCostoAnualPorPlazo(plazoIndicadores);
    var tasaNetaCostoIndicadores = window.maxxData.tasaSolucion - costoIndicadores;
    var realNetaCostoIndicadores = ((1 + tasaNetaCostoIndicadores) / (1 + window.maxxData.inflacion) - 1);

    var elBruta = document.getElementById('maxx-bruta-out');
    if (elBruta) elBruta.textContent = (window.maxxData.tasaSolucion*100).toFixed(2) + '%';
    var elNominalNeta = document.getElementById('maxx-nominalneta-out');
    if (elNominalNeta) elNominalNeta.textContent = (tasaNetaCostoIndicadores*100).toFixed(2) + '%';
    var elInflacionCascada = document.getElementById('maxx-inflacioncascada-out');
    if (elInflacionCascada) elInflacionCascada.textContent = (window.maxxData.inflacion*100).toFixed(2) + '%';
    var outNeto = document.getElementById('maxx-realneto-out');
    if (outNeto) outNeto.textContent = (realNetaCostoIndicadores*100).toFixed(2) + '%';
  };

  // ---------- PANEL 3: Seccion III (Con que Cuentas) ----------
  window.maxxData.capacidadAhorro = window.maxxData.capacidadAhorro || 0;
  window.maxxData.tieneAfore = window.maxxData.tieneAfore || null;
  window.maxxData.ley73 = window.maxxData.ley73 || null;
  window.maxxData.aniosCotizando = window.maxxData.aniosCotizando || 0;
  window.maxxData.sueldoBruto = window.maxxData.sueldoBruto || 0;
  window.maxxData.ingresoActual = window.maxxData.ingresoActual || 0;
  window.maxxData.conyugeApoya = window.maxxData.conyugeApoya || null;
  window.maxxData.conyugeAfore = window.maxxData.conyugeAfore || null;
  window.maxxData.conyugeLey73 = window.maxxData.conyugeLey73 || null;
  window.maxxData.conyugeAnios = window.maxxData.conyugeAnios || 0;
  window.maxxData.conyugeSueldo = window.maxxData.conyugeSueldo || 0;
  window.maxxData.conyugeIngreso = window.maxxData.conyugeIngreso || 0;
  window.maxxData.tieneAhorros = window.maxxData.tieneAhorros || null;
  window.maxxData.montoAhorros = window.maxxData.montoAhorros || 0;
  window.maxxData.casaPropia = window.maxxData.casaPropia || null;
  window.maxxData.valorCasa = window.maxxData.valorCasa || 0;
  window.maxxData.otraFuente = window.maxxData.otraFuente || null;
  window.maxxData.montoOtraFuente = window.maxxData.montoOtraFuente || 0;

  function maxxPill(name, value, current, label) {
    var activo = current === value;
    return '<button type="button" data-pill="' + name + '" data-val="' + value + '" style="flex:1;padding:8px;border-radius:8px;border:1.5px solid ' + (activo ? '#042C53' : '#D3D1C7') + ';background:' + (activo ? '#042C53' : '#fff') + ';color:' + (activo ? '#fff' : '#5F5E5A') + ';font-size:12px;font-weight:600;cursor:pointer;">' + label + '</button>';
  }

  function renderPanelEsencial(unlocked) {
    var el = document.getElementById('maxx-panel-2');
    var lockIcon = unlocked ? '' : '🔒 ';
    var titleColor = unlocked ? '#042C53' : '#5F5E5A';

    if (!unlocked) {
      el.innerHTML = '<div style="font-size:15px;color:' + titleColor + ';font-weight:700;letter-spacing:0.5px;">' + lockIcon + 'SECCIÓN II · CON QUÉ CUENTAS</div>';
      return;
    }

    var d = window.maxxData;

    var html = '<div style="font-size:15px;color:#042C53;font-weight:700;margin-bottom:4px;letter-spacing:0.5px;">SECCIÓN II · CON QUÉ CUENTAS</div>' +
      '<div style="font-size:13px;font-weight:500;color:#3B6D11;margin-bottom:8px;line-height:1.4;">Solo cuenta lo que ya tienes hoy — nada de ingresos futuros inciertos.</div>';

    var plazo = (d.edadRetiro || 65) - (d.edadActual || 0);
    var minimoAportacion = maxxMinimoAportacion(plazo);
    html += '<div style="margin-bottom:7px;">' +
      '<div style="font-size:12px;color:#042C53;font-weight:600;margin-bottom:4px;">Capacidad de ahorro mensual</div>' +
      '<input type="text" id="maxx-capacidad" placeholder="$ 5,000" value="' + (d.capacidadAhorro ? '$'+d.capacidadAhorro.toLocaleString('es-MX') : '') + '" style="width:100%;padding:8px 10px;border-radius:8px;border:1px solid #D3D1C7;font-size:13px;box-sizing:border-box;">' +
      '<div id="maxx-capacidad-warn" style="font-size:12px;color:#042C53;margin-top:4px;display:none;"></div>' +
      '<div style="font-size:12px;color:#5F5E5A;margin-top:4px;">Mínimo $' + minimoAportacion.toLocaleString('es-MX') + '/mes para tu plazo de ' + plazo + ' años. Tu aportación sube cada año con la inflación que elegiste (cada febrero), y el mínimo también.</div>' +
      '</div>';
    var paso1Completo = d.capacidadAhorro >= minimoAportacion;

    if (paso1Completo) {
      html += '<div style="margin-bottom:9px;">' +
        '<div style="font-size:12px;color:#042C53;font-weight:600;margin-bottom:4px;">¿Tienes AFORE?</div>' +
        '<div style="display:flex;gap:8px;">' + maxxPill('tieneAfore','S',d.tieneAfore,'Sí') + maxxPill('tieneAfore','N',d.tieneAfore,'No') + '</div>';
      if (d.tieneAfore === 'S') {
        html += '<div style="margin-top:6px;display:flex;gap:8px;">' +
          '<div style="flex:1;"><div style="font-size:13px;color:#042C53;font-weight:600;margin-bottom:4px;">Años cotizando</div>' +
          '<input type="number" id="maxx-anios-cot" min="0" placeholder="Ej. 12" value="' + (d.aniosCotizando || '') + '" style="width:100%;padding:7px;border-radius:6px;border:1px solid #D3D1C7;font-size:12px;box-sizing:border-box;"></div>' +
          '<div style="flex:1;"><div style="font-size:13px;color:#042C53;font-weight:600;margin-bottom:4px;">Sueldo BRUTO mensual</div>' +
          '<input type="text" id="maxx-sueldo-bruto" placeholder="$ 20,000" value="' + (d.sueldoBruto ? '$'+d.sueldoBruto.toLocaleString('es-MX') : '') + '" style="width:100%;padding:7px;border-radius:6px;border:1px solid #D3D1C7;font-size:12px;box-sizing:border-box;"></div>' +
          '</div>' +
          '<div style="margin-top:6px;">' +
          '<div style="font-size:13px;color:#042C53;font-weight:600;margin-bottom:4px;">¿Cotizaste por primera vez antes de julio 1997?</div>' +
          '<div style="display:flex;gap:8px;">' + maxxPill('ley73','S',d.ley73,'Sí (Ley 73)') + maxxPill('ley73','N',d.ley73,'No (Ley 97)') + '</div>' +
          '</div>';
      } else if (d.tieneAfore === 'N') {
        html += '<div style="margin-top:6px;">' +
          '<div style="font-size:13px;color:#042C53;font-weight:600;margin-bottom:4px;">Ingreso actual libre de impuestos</div>' +
          '<input type="text" id="maxx-ingreso-actual" placeholder="$ 15,000" value="' + (d.ingresoActual ? '$'+d.ingresoActual.toLocaleString('es-MX') : '') + '" style="width:100%;padding:7px;border-radius:6px;border:1px solid #D3D1C7;font-size:12px;box-sizing:border-box;"></div>';
      }
      html += '</div>';
    }

    el.innerHTML = html;
    maxxWireEsencial();
  }

  var maxxDebounceTimerEsencial = null;
  function maxxDebounceRevelarEsencial() {
    if (maxxDebounceTimerEsencial) clearTimeout(maxxDebounceTimerEsencial);
    maxxDebounceTimerEsencial = setTimeout(function() { renderPanelEsencial(true); }, 700);
  }

  function maxxMoneyFieldEsencial(id, dataKey) {
    var input = document.getElementById(id);
    if (!input) return;
    input.addEventListener('input', function() {
      var digits = this.value.replace(/[^0-9]/g, '');
      var num = parseInt(digits, 10) || 0;
      window.maxxData[dataKey] = num;
      this.value = num ? ('$' + num.toLocaleString('es-MX')) : '';
      maxxCheckEsencial();
      maxxDebounceRevelarEsencial();
    });
    input.addEventListener('blur', function() { renderPanelEsencial(true); });
  }

  function maxxWireEsencial() {
    var el = document.getElementById('maxx-panel-2');

    var capacidad = document.getElementById('maxx-capacidad');
    if (capacidad) capacidad.addEventListener('input', function() {
      var digits = this.value.replace(/[^0-9]/g, '');
      var num = parseInt(digits, 10) || 0;
      window.maxxData.capacidadAhorro = num;
      this.value = num ? ('$' + num.toLocaleString('es-MX')) : '';
      var plazo = (window.maxxData.edadRetiro || 65) - (window.maxxData.edadActual || 0);
      var minimo = maxxMinimoAportacion(plazo);
      var warnEl = document.getElementById('maxx-capacidad-warn');
      if (num > 0 && num < minimo) {
        warnEl.style.display = 'block';
        warnEl.textContent = '⚠ El mínimo para un plazo de ' + plazo + ' años es $' + minimo.toLocaleString('es-MX') + '/mes.';
      } else {
        warnEl.style.display = 'none';
      }
      maxxCheckEsencial();
      maxxDebounceRevelarEsencial();
    });
    if (capacidad) capacidad.addEventListener('blur', function() { renderPanelEsencial(true); });

    el.querySelectorAll('[data-pill]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var name = this.getAttribute('data-pill');
        var val = this.getAttribute('data-val');
        window.maxxData[name] = val;
        renderPanelEsencial(true);
      });
    });

    var anios = document.getElementById('maxx-anios-cot');
    if (anios) anios.addEventListener('input', function() {
      window.maxxData.aniosCotizando = parseInt(this.value, 10) || 0;
      maxxCheckEsencial();
      maxxDebounceRevelarEsencial();
    });
    if (anios) anios.addEventListener('blur', function() { renderPanelEsencial(true); });

    maxxMoneyFieldEsencial('maxx-sueldo-bruto', 'sueldoBruto');
    maxxMoneyFieldEsencial('maxx-ingreso-actual', 'ingresoActual');

    maxxCheckEsencial();
  }

  window.maxxCheckEsencial = function() {
    var d = window.maxxData;
    var plazo = (d.edadRetiro || 65) - (d.edadActual || 0);
    var minimoAportacion = maxxMinimoAportacion(plazo);
    var completo = d.capacidadAhorro >= minimoAportacion && d.tieneAfore &&
      (d.tieneAfore === 'N' ? d.ingresoActual > 0 : (d.aniosCotizando > 0 && d.sueldoBruto > 0 && d.ley73));

    if (completo) {
      if (!d.conyugeApoya) d.conyugeApoya = 'N';
      if (!d.tieneAhorros) d.tieneAhorros = 'N';
      if (d.casaPropia === null || d.casaPropia === undefined) d.casaPropia = 'N';
      if (d.otraFuente === null || d.otraFuente === undefined) d.otraFuente = 'N';
    }

    window.maxxData.seccion3Valida = completo;
    paint('maxx-panel-grafica', completo);
    paint('maxx-panel-5', completo);
    paint('maxx-panel-califn1', completo);
    paint('maxx-panel-califn2', completo);
    paint('maxx-panel-cta', completo);
    paint('maxx-panel-indicadores', completo);
    paint('maxx-panel-apoyo', completo);
    var seccion4Wrapper = document.getElementById('maxx-seccion4-wrapper');
    if (seccion4Wrapper) seccion4Wrapper.style.display = completo ? 'block' : 'none';
    var imgCta = document.getElementById('maxx-imagen-cta');
    if (imgCta) imgCta.style.display = completo ? 'block' : 'none';
    if (completo) {
      maxxRenderizarResultados();
      renderPanelIndicadores(true);
      renderPanelApoyo(true);
    } else {
      renderPlaceholder('maxx-panel-grafica', 'GRÁFICA · ACUMULACIÓN Y DESACUMULACIÓN');
      renderPlaceholder('maxx-panel-5', 'SECCIÓN III · RESULTADOS');
      renderPlaceholder('maxx-panel-califn1', 'SIN TU Propuesta de Aportaciones');
      renderPlaceholder('maxx-panel-califn2', 'CON TU Propuesta de Aportaciones');
      renderPlaceholder('maxx-panel-cta', 'AGENDA TU CITA');
      renderPlaceholder('maxx-panel-indicadores', 'Indicadores Financieros');
      renderPlaceholder('maxx-panel-apoyo', 'Apoyo de tu cónyuge');
    }
  };

  // ---------- PANEL APOYO: Datos Relevantes (parte 2) — cónyuge, ahorros, casa, otra fuente ----------
  function renderPanelApoyo(unlocked) {
    var el = document.getElementById('maxx-panel-apoyo');
    var lockIcon = unlocked ? '' : '🔒 ';
    var titleColor = unlocked ? '#042C53' : '#5F5E5A';

    if (!unlocked) {
      el.innerHTML = '<div style="font-size:15px;color:' + titleColor + ';font-weight:700;letter-spacing:0.5px;">' + lockIcon + 'Apoyo de tu cónyuge</div>';
      return;
    }

    var d = window.maxxData;
    var html = '<div style="font-size:15px;color:#042C53;font-weight:700;margin-bottom:8px;letter-spacing:0.5px;">Apoyo de tu cónyuge</div>';

    html += '<div style="margin-bottom:9px;">' +
      '<div style="font-size:12px;color:#042C53;font-weight:600;margin-bottom:4px;">¿Tu cónyuge apoya a cubrir el retiro?</div>' +
      '<div style="display:flex;gap:8px;">' + maxxPill('conyugeApoya','S',d.conyugeApoya,'Sí') + maxxPill('conyugeApoya','N',d.conyugeApoya,'No') + '</div>';
    if (d.conyugeApoya === 'S') {
      html += '<div style="margin-top:6px;"><div style="font-size:13px;color:#042C53;font-weight:600;margin-bottom:4px;">Edad actual del cónyuge</div>' +
        '<input type="number" id="maxx-conyuge-edad" min="18" max="90" placeholder="Ej. 43" value="' + (d.conyugeEdadActual || '') + '" style="width:100%;padding:7px;border-radius:6px;border:1px solid #D3D1C7;font-size:12px;box-sizing:border-box;"></div>';
      if (d.conyugeEdadActual > 0) {
        html += '<div style="margin-top:6px;">' +
          '<div style="font-size:13px;color:#042C53;font-weight:600;margin-bottom:4px;">¿Tu cónyuge tiene AFORE?</div>' +
          '<div style="display:flex;gap:8px;">' + maxxPill('conyugeAfore','S',d.conyugeAfore,'Sí') + maxxPill('conyugeAfore','N',d.conyugeAfore,'No') + '</div></div>';
        if (d.conyugeAfore === 'S') {
          html += '<div style="margin-top:6px;display:flex;gap:8px;">' +
            '<div style="flex:1;"><div style="font-size:13px;color:#042C53;font-weight:600;margin-bottom:4px;">Años cotizando (cónyuge)</div>' +
            '<input type="number" id="maxx-conyuge-anios" min="0" placeholder="Ej. 10" value="' + (d.conyugeAnios || '') + '" style="width:100%;padding:7px;border-radius:6px;border:1px solid #D3D1C7;font-size:12px;box-sizing:border-box;"></div>' +
            '<div style="flex:1;"><div style="font-size:13px;color:#042C53;font-weight:600;margin-bottom:4px;">Sueldo BRUTO (cónyuge)</div>' +
            '<input type="text" id="maxx-conyuge-sueldo" placeholder="$ 18,000" value="' + (d.conyugeSueldo ? '$'+d.conyugeSueldo.toLocaleString('es-MX') : '') + '" style="width:100%;padding:7px;border-radius:6px;border:1px solid #D3D1C7;font-size:12px;box-sizing:border-box;"></div>' +
            '</div>' +
            '<div style="margin-top:6px;">' +
            '<div style="font-size:13px;color:#042C53;font-weight:600;margin-bottom:4px;">¿Cotizó antes de julio 1997?</div>' +
            '<div style="display:flex;gap:8px;">' + maxxPill('conyugeLey73','S',d.conyugeLey73,'Sí (Ley 73)') + maxxPill('conyugeLey73','N',d.conyugeLey73,'No (Ley 97)') + '</div></div>';
        } else if (d.conyugeAfore === 'N') {
          html += '<div style="margin-top:6px;"><div style="font-size:13px;color:#042C53;font-weight:600;margin-bottom:4px;">Ingreso actual del cónyuge</div>' +
            '<input type="text" id="maxx-conyuge-ingreso" placeholder="$ 12,000" value="' + (d.conyugeIngreso ? '$'+d.conyugeIngreso.toLocaleString('es-MX') : '') + '" style="width:100%;padding:7px;border-radius:6px;border:1px solid #D3D1C7;font-size:12px;box-sizing:border-box;"></div>';
        }
      }
    }
    html += '</div>';

    html += maxxSabiasQueHTML('salario', '¿Cuánto ha crecido el salario real en México?', 0);

    if (d.tieneAfore === 'S' && d.aniosCotizando > 0 && (d.aniosCotizando * 54) < 875) {
      html += maxxSabiasQueHTML('semanas', '¿Qué pasa si no completas tus semanas del IMSS?', 6);
    }

    el.innerHTML = html;
    maxxWireApoyo();
    maxxWireSabiasQue('salario');
    if (d.tieneAfore === 'S' && d.aniosCotizando > 0 && (d.aniosCotizando * 54) < 875) {
      maxxWireSabiasQue('semanas');
    }
  }

  var maxxDebounceTimerApoyo = null;
  function maxxDebounceRevelarApoyo() {
    if (maxxDebounceTimerApoyo) clearTimeout(maxxDebounceTimerApoyo);
    maxxDebounceTimerApoyo = setTimeout(function() { renderPanelApoyo(true); }, 700);
  }

  function maxxMoneyFieldApoyo(id, dataKey) {
    var input = document.getElementById(id);
    if (!input) return;
    input.addEventListener('input', function() {
      var digits = this.value.replace(/[^0-9]/g, '');
      var num = parseInt(digits, 10) || 0;
      window.maxxData[dataKey] = num;
      this.value = num ? ('$' + num.toLocaleString('es-MX')) : '';
      if (window.maxxData.seccion3Valida) { maxxRenderizarResultados(); }
      maxxDebounceRevelarApoyo();
    });
    input.addEventListener('blur', function() { renderPanelApoyo(true); });
  }

  function maxxWireApoyo() {
    var el = document.getElementById('maxx-panel-apoyo');

    el.querySelectorAll('[data-pill]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var name = this.getAttribute('data-pill');
        var val = this.getAttribute('data-val');
        window.maxxData[name] = val;
        renderPanelApoyo(true);
        if (window.maxxData.seccion3Valida) { maxxRenderizarResultados(); }
      });
    });

    var conyugeAnios = document.getElementById('maxx-conyuge-anios');
    if (conyugeAnios) conyugeAnios.addEventListener('input', function() {
      window.maxxData.conyugeAnios = parseInt(this.value, 10) || 0;
      if (window.maxxData.seccion3Valida) { maxxRenderizarResultados(); }
      maxxDebounceRevelarApoyo();
    });
    if (conyugeAnios) conyugeAnios.addEventListener('blur', function() { renderPanelApoyo(true); });
    var conyugeEdad = document.getElementById('maxx-conyuge-edad');
    if (conyugeEdad) conyugeEdad.addEventListener('input', function() {
      window.maxxData.conyugeEdadActual = parseInt(this.value, 10) || 0;
      if (window.maxxData.seccion3Valida) { maxxRenderizarResultados(); }
      maxxDebounceRevelarApoyo();
    });
    if (conyugeEdad) conyugeEdad.addEventListener('blur', function() { renderPanelApoyo(true); });

    maxxMoneyFieldApoyo('maxx-conyuge-sueldo', 'conyugeSueldo');
    maxxMoneyFieldApoyo('maxx-conyuge-ingreso', 'conyugeIngreso');
    maxxMoneyFieldApoyo('maxx-monto-ahorros', 'montoAhorros');
    maxxMoneyFieldApoyo('maxx-valor-casa', 'valorCasa');
    maxxMoneyFieldApoyo('maxx-monto-otra', 'montoOtraFuente');
  }

  // ---------- Panel "Juega con tus números" (sliders) ----------
  var MAXX_JUEGA = [
    { k: 'aport', t: 'Tu aportación mensual', fmt: function(v) { return '$' + Math.round(v).toLocaleString('es-MX'); } },
    { k: 'monto', t: 'Lo que deseas al mes en tu retiro (pesos de hoy)', fmt: function(v) { return '$' + Math.round(v).toLocaleString('es-MX'); } },
    { k: 'tasa', t: 'Tasa de interés que genera tu plan', fmt: function(v) { return v.toFixed(2) + '%'; } },
    { k: 'inf', t: 'Inflación', fmt: function(v) { return v.toFixed(2) + '%'; } }
  ];
  function maxxJuegaConf(d) {
    var plazo = (d.edadRetiro || 65) - (d.edadActual || 0);
    var minA = maxxMinimoAportacion(plazo);
    var actA = d.capacidadAhorro || minA, actM = d.montoDeseado || 10000;
    if (!window.maxxJuegaMax) window.maxxJuegaMax = { a: Math.max(50000, Math.ceil(actA * 2 / 1000) * 1000), m: Math.max(100000, Math.ceil(actM * 2 / 5000) * 5000) };
    return {
      aport: { min: minA, max: window.maxxJuegaMax.a, step: 500, val: actA },
      monto: { min: 5000, max: window.maxxJuegaMax.m, step: 1000, val: actM },
      tasa: { min: 8.82, max: 20, step: 0.05, val: d.tasaSolucion * 100 },
      inf: { min: 4, max: 12, step: 0.05, val: d.inflacion * 100 }
    };
  }
  function maxxJuegaHTML(d, r) {
    var c = maxxJuegaConf(d);
    var filas = MAXX_JUEGA.map(function(x) {
      var q = c[x.k];
      return '<div style="margin-bottom:12px;"><div style="display:flex;justify-content:space-between;gap:8px;font-size:13px;color:#042C53;font-weight:700;"><span>' + x.t + '</span><span id="maxx-juega-out-' + x.k + '" style="white-space:nowrap;">' + x.fmt(q.val) + '</span></div>' +
        '<input type="range" data-juega="' + x.k + '" min="' + q.min + '" max="' + q.max + '" step="' + q.step + '" value="' + Math.min(q.max, Math.max(q.min, q.val)) + '" style="width:100%;accent-color:#EF9F27;"></div>';
    }).join('');
    return '<div style="margin-top:16px;border-top:1px solid #D3D1C7;padding-top:12px;text-align:left;">' +
      '<div style="font-size:15px;color:#042C53;font-weight:800;margin-bottom:3px;">🎛️ ¿Cómo llego al 100? Muévele tú</div>' +
      '<div style="font-size:12px;color:#5F5E5A;line-height:1.4;margin-bottom:10px;">Mueve las barras y mira cómo cambia tu calificación al instante. Así ves qué tanto pesa cada cosa.</div>' +
      '<div id="maxx-juega-calif" style="background:#EAF3DE;border-radius:8px;padding:8px;text-align:center;font-size:14px;color:#3B6D11;font-weight:800;margin-bottom:12px;">Tu calificación: ' + r.califCon + '/100</div>' +
      filas + '</div>';
  }
  function maxxJuegaSync(d, r) {
    var box = document.getElementById('maxx-juega');
    if (!box) return;
    var c = maxxJuegaConf(d);
    MAXX_JUEGA.forEach(function(x) {
      var inp = box.querySelector('[data-juega="' + x.k + '"]');
      var out = document.getElementById('maxx-juega-out-' + x.k);
      if (out) out.textContent = x.fmt(c[x.k].val);
      if (inp && document.activeElement !== inp && !window.maxxJuegaArrastrando) {
        inp.min = c[x.k].min; inp.max = c[x.k].max; inp.value = c[x.k].val;
      }
    });
    var cal = document.getElementById('maxx-juega-calif');
    if (cal) cal.textContent = 'Tu calificación: ' + r.califCon + '/100' + (r.califCon >= 100 ? ' 🎉' : '');
  }
  function maxxWireJuega() {
    var box = document.getElementById('maxx-juega');
    if (!box || box.getAttribute('data-wired')) return;
    box.setAttribute('data-wired', '1');
    var tmr = null;
    var fin = function() { window.maxxJuegaArrastrando = false; };
    box.addEventListener('pointerdown', function() { window.maxxJuegaArrastrando = true; });
    box.addEventListener('pointerup', fin); box.addEventListener('touchend', fin); box.addEventListener('change', fin);
    box.querySelectorAll('[data-juega]').forEach(function(inp) {
      inp.addEventListener('input', function() {
        var v = parseFloat(this.value), k = this.getAttribute('data-juega'), D = window.maxxData;
        if (k === 'aport') {
          D.capacidadAhorro = v;
          var e1 = document.getElementById('maxx-capacidad'); if (e1) e1.value = '$' + Math.round(v).toLocaleString('es-MX');
        } else if (k === 'monto') {
          D.montoDeseado = v;
          var e2 = document.getElementById('maxx-monto-deseado'); if (e2) e2.value = '$' + Math.round(v).toLocaleString('es-MX');
        } else if (k === 'tasa') {
          D.tasaSolucion = v / 100;
          var e3 = document.getElementById('maxx-tasa'); if (e3) e3.value = v;
          var o3 = document.getElementById('maxx-tasa-out'); if (o3) o3.textContent = v.toFixed(2) + '%';
        } else {
          D.inflacion = v / 100;
          var e4 = document.getElementById('maxx-inflacion'); if (e4) e4.value = v;
          var o4 = document.getElementById('maxx-inflacion-out'); if (o4) o4.textContent = v.toFixed(2) + '%';
        }
        var out = document.getElementById('maxx-juega-out-' + k);
        var def = MAXX_JUEGA.filter(function(x) { return x.k === k; })[0];
        if (out && def) out.textContent = def.fmt(v);
        if (tmr) clearTimeout(tmr);
        tmr = setTimeout(function() { maxxActualizarTasaReal(); maxxRenderizarResultados(); }, 120);
      });
    });
  }

  window.maxxRenderizarResultados = maxxRenderizarResultados;
  function maxxRenderizarResultados() {
    var d = window.maxxData;
    var r = maxxCorrerMotor(d, {});
    window.maxxUltimoResultado = r;

    var fondoAlRetiro = 0;
    var pensionMensualAlRetiro = 0;
    r.filas.forEach(function(f) {
      if (f.fase === 'Retiro' && f.capitalCombinado !== null && fondoAlRetiro === 0) {
        fondoAlRetiro = f.capitalCombinado;
        pensionMensualAlRetiro = f.pensionMensual || 0;
      }
    });
    var fondoAportaciones = 0;
    for (var iF = 0; iF < r.filas.length; iF++) {
      var fF = r.filas[iF];
      if (fF.fase === 'Retiro' && fF.capitalCombinado !== null) { fondoAportaciones = fF.solucionMaxx || 0; break; }
    }
    window.maxxData.fondoAportaciones = fondoAportaciones;
    window.maxxData.fondoAlRetiro = fondoAlRetiro;
    window.maxxData.pensionMensualAlRetiro = pensionMensualAlRetiro;

    var edadEsperanzaVida = r.edadRetiro + r.esperanzaVida;
    var svg = maxxGenerarSVGGrafica(r.filas, {
      ancho: 1000, alto: 460, edadMaxima: 90,
      edadEsperanzaVida: edadEsperanzaVida, edadRetiro: r.edadRetiro,
      calloutRetiro: {
        acumulado: fondoAlRetiro,
        pension: pensionMensualAlRetiro,
        deseado: d.montoDeseado * Math.pow(1 + d.inflacion, r.edadRetiro - d.edadActual)
      }
    });
    document.getElementById('maxx-panel-grafica').innerHTML =
      '<div style="font-size:13px;color:#042C53;font-weight:700;margin-bottom:4px;letter-spacing:0.5px;">GRÁFICA · ACUMULACIÓN Y DESACUMULACIÓN</div>' +
      '<div class="maxx-gira-pantalla" style="background:#FCEBD9;border-radius:8px;padding:8px 10px;margin-bottom:8px;font-size:12px;color:#042C53;text-align:center;">📱↻ Gira tu pantalla para ver la gráfica más grande</div>' +
      svg +
      '<div style="font-size:13px;font-weight:600;color:#042C53;text-align:center;margin-top:-4px;">Montos a tus ' + r.edadRetiro + ' años de edad <span style="font-weight:400;color:#5F5E5A;">(pesos de ese año, no de hoy)</span>:</div>' +
      '<div style="font-size:13px;color:#042C53;text-align:center;margin:6px 4px 2px;line-height:1.45;background:#EAF1F8;border-radius:8px;padding:8px 10px;"><strong>Tu aportación empieza en <span style="white-space:nowrap;">$' + Math.round(d.capacidadAhorro).toLocaleString('es-MX') + '/mes</span></strong> y sube cada febrero con la inflación (' + (d.inflacion*100).toFixed(2) + '%): en tu último año aportarás <strong style="white-space:nowrap;">≈&nbsp;$' + Math.round(d.capacidadAhorro*Math.pow(1+d.inflacion, Math.max(0,r.edadRetiro-d.edadActual-1))).toLocaleString('es-MX') + '/mes</strong>.<br>Ojo: en pesos de hoy, sigue siendo el <strong>mismo esfuerzo (<span style="white-space:nowrap;">≈&nbsp;$' + Math.round(d.capacidadAhorro).toLocaleString('es-MX') + ' de hoy</span>)</strong>: sube el número, no tu sacrificio.</div>' +
      '<div style="display:flex;flex-wrap:wrap;justify-content:center;column-gap:22px;row-gap:6px;margin-top:6px;">' +
        '<div style="display:flex;align-items:center;gap:6px;"><div style="width:11px;height:11px;border-radius:50%;background:#639922;"></div><span style="font-size:13px;font-weight:700;color:#3D3B36;">Acumulado: $' + Math.round(fondoAlRetiro).toLocaleString('es-MX') + '</span></div>' +
        '<div style="display:flex;align-items:center;gap:6px;"><div style="width:11px;height:11px;border-radius:50%;background:#888780;"></div><span style="font-size:13px;font-weight:700;color:#3D3B36;">Deseado: $' + Math.round(d.montoDeseado * Math.pow(1 + d.inflacion, r.edadRetiro - d.edadActual)).toLocaleString('es-MX') + '/mes</span></div>' +
        '<div style="display:flex;align-items:center;gap:6px;"><div style="width:11px;height:11px;border-radius:50%;background:#042C53;"></div><span style="font-size:13px;font-weight:700;color:#3D3B36;">Pensión: $' + Math.round(pensionMensualAlRetiro).toLocaleString('es-MX') + '/mes</span></div>' +
      '</div>' +
      '<div style="display:flex;flex-wrap:wrap;justify-content:center;column-gap:22px;row-gap:4px;margin-top:10px;padding-top:8px;border-top:1px solid #E6E4DA;">' + maxxGenerarLeyendaHTML() + '</div>' +
      '<div style="display:flex;gap:8px;margin-top:10px;">' +
        '<div id="maxx-zona-comoleer" style="flex:1;">' +
          '<button type="button" id="maxx-toggle-comoleer" style="border:none;background:#E8EEF4;border-radius:8px;padding:8px 10px;width:100%;text-align:left;color:#042C53;font-size:12px;font-weight:600;cursor:pointer;">📊 ¿Cómo leer TU gráfica? →</button>' +
          '<div id="maxx-cuerpo-comoleer" style="display:none;background:#fff;border-radius:8px;padding:10px;margin-top:6px;font-size:13px;color:#3D3B36;line-height:1.4;">' +
            '<strong style="color:#042C53;">①</strong> <strong style="color:#042C53;">Azul</strong> y <strong style="color:#EF9F27;">naranja</strong>: tu dinero creciendo mes a mes, hasta tu retiro.<br>' +
            '<strong style="color:#042C53;">②</strong> Al llegar a tu retiro, se SUMAN y nace la línea <strong style="color:#639922;">verde</strong>.<br>' +
            '<strong style="color:#042C53;">③</strong> La <strong style="color:#639922;">verde</strong> solo BAJA — cada mes se usa un poco para completar lo que tu pensión no alcanza.<br>' +
            '<strong style="color:#042C53;">④</strong> La línea vertical <strong style="color:#042C53;">roja</strong> marca tu esperanza de vida; la <strong style="color:#042C53;">azul marino</strong>, tu edad de retiro.<br>' +
            '<strong style="color:#042C53;">⑤</strong> Si la <strong style="color:#639922;">verde</strong> llega a $0 antes de tu esperanza de vida, tu capital se agotó — de ahí en adelante vives solo de tu pensión (o sin ingreso, si no tienes).' +
          '</div>' +
        '</div>' +
        '<div id="maxx-zona-notatransparencia" style="flex:1;">' +
          '<button type="button" id="maxx-toggle-notatransparencia" style="border:none;background:#FCEBD9;border-radius:8px;padding:8px 10px;width:100%;text-align:left;color:#042C53;font-size:12px;font-weight:600;cursor:pointer;">⚠️ Nota de Transparencia MAXX →</button>' +
          '<div id="maxx-cuerpo-notatransparencia" style="display:none;background:#fff;border-radius:8px;padding:10px;margin-top:6px;font-size:12px;color:#3D3B36;line-height:1.4;">' +
            '<strong>OJO al comparar cotizaciones.</strong> Otros cotizadores <strong>NO restan costos</strong>, y muchos <strong>ni siquiera calculan tu pensión</strong>.<br>' +
            'Este cálculo YA incluye: a) el <strong>costo real</strong> de tu plan, b) tu <strong>pensión IMSS/AFORE</strong>.<br>' +
            'Por eso, si comparas cifras, <strong>MAXX puede verse con un monto menor</strong>.<br>' +
            '<strong>Tu futuro merece números reales — así te los entrega MAXX.</strong>' +
          '</div>' +
        '</div>' +
      '</div>';

    var toggleComoLeer = document.getElementById('maxx-toggle-comoleer');
    var zonaComoLeer = document.getElementById('maxx-zona-comoleer');
    if (toggleComoLeer) {
      toggleComoLeer.addEventListener('click', function() {
        var cuerpo = document.getElementById('maxx-cuerpo-comoleer');
        var abrir = cuerpo.style.display === 'none';
        cuerpo.style.display = abrir ? 'block' : 'none';
      });
      zonaComoLeer.addEventListener('mouseleave', function() {
        document.getElementById('maxx-cuerpo-comoleer').style.display = 'none';
      });
    }
    var toggleNotaTransparencia = document.getElementById('maxx-toggle-notatransparencia');
    var zonaNotaTransparencia = document.getElementById('maxx-zona-notatransparencia');
    if (toggleNotaTransparencia) {
      toggleNotaTransparencia.addEventListener('click', function() {
        var cuerpo = document.getElementById('maxx-cuerpo-notatransparencia');
        var abrir = cuerpo.style.display === 'none';
        cuerpo.style.display = abrir ? 'block' : 'none';
      });
      zonaNotaTransparencia.addEventListener('mouseleave', function() {
        document.getElementById('maxx-cuerpo-notatransparencia').style.display = 'none';
      });
    }

    var mensajeSin = 'Este es tu punto de partida. Vamos a mejorarlo.';
    document.getElementById('maxx-panel-califn1').innerHTML =
      '<div style="text-align:center;">' +
        '<div style="font-size:15px;color:#042C53;font-weight:700;letter-spacing:0.5px;margin-bottom:14px;">TUS CALIFICACIONES</div>' +
        '<div style="font-size:15px;color:#5F5E5A;font-weight:700;margin-bottom:8px;">SIN TU Propuesta de Aportaciones</div>' +
        '<div style="font-size:52px;font-weight:800;color:#042C53;line-height:1;">' + r.califSin + '<span style="font-size:20px;">/100</span></div>' +
        '<div style="font-size:15px;color:#042C53;font-weight:700;margin-top:5px;">Tu GAP: ' + (100 - r.califSin) + '%</div>' +
        '<div style="font-size:13px;color:#042C53;font-weight:600;margin-top:6px;line-height:1.4;">' + mensajeSin + '</div>' +
      '</div>';

    var mensajeCon = r.califCon >= 100
      ? 'Con TUS Aportaciones podrás cerrar la brecha — en tu Cita, MAXX te dirá cómo contratar TU Plan y aprovechar todos sus beneficios.'
      : 'Con TUS Aportaciones cierras una parte de la brecha — en tu Cita MAXX te ayudará a cerrar el resto.';
    var htmlCalif2 =
      '<div style="text-align:center;">' +
        '<div style="font-size:15px;color:#5F5E5A;font-weight:700;margin-bottom:8px;">CON TU Propuesta de Aportaciones</div>' +
        '<div style="font-size:52px;font-weight:800;color:#3B6D11;line-height:1;">' + r.califCon + '<span style="font-size:20px;">/100</span></div>' +
        '<div style="font-size:15px;color:#042C53;font-weight:700;margin-top:5px;">Tu GAP: ' + (100 - r.califCon) + '%</div>' +
        '<div style="font-size:13px;color:#3B6D11;font-weight:700;margin-top:6px;line-height:1.4;">' + mensajeCon + '</div>' +
      '</div>';
    var pc2 = document.getElementById('maxx-panel-califn2');
    if (!document.getElementById('maxx-juega')) {
      pc2.innerHTML = '<div id="maxx-califn2-top">' + htmlCalif2 + '</div><div id="maxx-juega">' + maxxJuegaHTML(d, r) + '</div>';
      maxxWireJuega();
    } else {
      document.getElementById('maxx-califn2-top').innerHTML = htmlCalif2;
    }
    maxxJuegaSync(d, r);

    var tasaNominalBrutaPct = d.tasaSolucion * 100;
    var tasaNominalNetaPct = r.tasaSolucionNeta * 100;
    var edadCapitalAgotado = null;
    r.filas.forEach(function(f) {
      if (f.fase === 'Retiro' && f.capitalCombinado !== null) edadCapitalAgotado = f.edad;
    });
    var textoCobertura = edadCapitalAgotado !== null
      ? 'hasta los ' + edadCapitalAgotado + ' años de edad'
      : 'durante toda tu esperanza de vida';

    var costoPct = (r.costoAnualAplicado * 100).toFixed(2);
    var filasCostoTabla = MAXX_TABLA_COSTO_PLAZO.map(function(row) {
      var esActual = row[1] === r.costoAnualAplicado;
      return '<tr style="' + (esActual ? 'background:#EAF3DE;font-weight:700;color:#3B6D11;' : 'color:#5F5E5A;') + '">' +
        '<td style="padding:4px 6px;">' + row[0] + ' años</td>' +
        '<td style="padding:4px 6px;text-align:right;">' + (row[1]*100).toFixed(2) + '%' + (esActual ? ' ◄ TU PLAZO' : '') + '</td></tr>';
    }).join('');
    var bloqueCosto =
      '<div style="display:flex;justify-content:space-between;margin-bottom:6px;">' +
        '<span style="font-size:13px;color:#5F5E5A;">Costo anual de tu plan <span style="font-weight:400;">(según tu plazo de ' + r.plazoComprometido + ' años)</span></span>' +
        '<span style="font-size:13px;font-weight:700;color:#042C53;">' + costoPct + '%</span>' +
      '</div>' +
      maxxSabiasQueHTML('costo', 'Entre más largo tu plazo, más bajo tu costo', 4).replace('margin-top:4px;', 'margin-top:4px;margin-bottom:6px;') ;

    document.getElementById('maxx-panel-5').innerHTML =
      '<div style="font-size:15px;color:#042C53;font-weight:700;margin-bottom:9px;letter-spacing:0.5px;">SECCIÓN III · RESULTADOS</div>' +
      '<div style="background:#EAF3DE;border-radius:10px;padding:14px;text-align:center;margin-bottom:10px;">' +
        '<div style="font-size:15px;color:#3B6D11;font-weight:700;margin-bottom:7px;line-height:1.4;">🎉 Esto es lo que se estima que tus aportaciones acumularán para tu retiro a los ' + r.edadRetiro + ' años de edad</div>' +
        '<div style="font-size:38px;font-weight:800;color:#3B6D11;line-height:1.1;">$' + Math.round(fondoAportaciones).toLocaleString('es-MX') + '</div>' +
        '<div style="font-size:13px;font-weight:400;color:#5F8A3A;margin-top:3px;">(en pesos de ese año, incluye inflación)</div>' +
        '<div style="font-size:13px;font-weight:600;color:#3B6D11;margin-top:4px;">Equivale a ≈ $' + Math.round(fondoAportaciones/Math.pow(1+d.inflacion, Math.max(1,r.edadRetiro-d.edadActual))).toLocaleString('es-MX') + ' de poder de compra de hoy</div>' +
        '<div style="font-size:15px;color:#3B6D11;font-weight:700;margin-top:11px;line-height:1.4;">MAXX te puede ayudar a lograr más.<br><strong>Agenda TU Cita.</strong></div>' +
      '</div>' +
      '<div style="font-size:12px;color:#042C53;font-weight:600;line-height:1.4;margin-bottom:10px;text-align:center;"><strong>Lo logras empezando con tan solo $' + Math.round(d.capacidadAhorro).toLocaleString('es-MX') + '/mes, que sube cada año con la inflación.</strong><br>Al seguir invirtiendo tu saldo, te alcanzará para tener el equivalente a $' + Math.round(d.montoDeseado).toLocaleString('es-MX') + '/mes de hoy, ' + textoCobertura + '.</div>' +
      maxxProyeccionHTML() +
      '<div id="maxx-bloque-opcion">' + maxxBloqueOpcionHTML(d, fondoAportaciones, r) + '</div>' +
      '<div style="font-size:13px;color:#042C53;font-weight:800;margin-bottom:6px;">En MAXX preferimos la transparencia</div>' +
      '<div style="font-size:12px;color:#5F5E5A;font-weight:500;line-height:1.4;margin-bottom:10px;">Tus aportaciones se invertirán a una <strong>tasa nominal de ' + tasaNominalBrutaPct.toFixed(2) + '% anual</strong> (estimado con S&P500).<br>Esta proyección ya <strong>descuenta el costo de tu plan</strong> (' + costoPct + '% anual, según tu plazo) — por eso creció con una <strong>tasa nominal neta de ' + tasaNominalNetaPct.toFixed(2) + '% anual</strong> (en pesos de cada año).<br>En poder de compra real — descontando la inflación — esto equivale a la <strong>Tasa Real Neta de ' + (r.tasaRealNetaCosto*100).toFixed(2) + '%</strong> que ves en la sección de Indicadores Financieros.</div>' +
      maxxComposicionHTML(d, r, pensionMensualAlRetiro, maxxSabiasQueHTML('esperanza', '¿Cuánto ha crecido la esperanza de vida en México?', 0).replace('margin-top:0px;','margin-top:0px;margin-bottom:8px;')) +
      bloqueCosto;

    maxxWireSabiasQue('costo');
    maxxWireSabiasQue('esperanza');
    var btnP = document.getElementById('maxx-sq-toggle-proyeccion'), bodyP = document.getElementById('maxx-sq-body-proyeccion');
    if (btnP && bodyP) btnP.addEventListener('click', function() {
      var abre = bodyP.style.display === 'none';
      bodyP.style.display = abre ? 'block' : 'none';
      btnP.lastChild.textContent = abre ? 'Cerrar ▲' : 'Léeme ▼';
    });
    maxxWireOpcion(d, fondoAportaciones, r);

    var bodyCosto = document.getElementById('maxx-sq-body-costo');
    if (bodyCosto) {
      bodyCosto.innerHTML = MAXX_SABIAS_QUE.costo +
        '<table style="width:100%;border-collapse:collapse;margin-top:6px;">' +
        '<tr style="font-weight:700;color:#042C53;"><td style="padding:4px 6px;">Plazo</td><td style="padding:4px 6px;text-align:right;">Costo Anual Promedio</td></tr>' +
        filasCostoTabla +
        '</table>';
    }

    document.getElementById('maxx-panel-cta').innerHTML =
      '<a href="https://meetings.hubspot.com/javier-rowe-hoppenstedt?utm_source=cuestionario&utm_medium=maxx_web&utm_campaign=calificacion" target="_blank" style="display:block;width:100%;padding:14px;border-radius:10px;border:none;background:#639922;color:#fff;font-size:15px;font-weight:800;cursor:pointer;line-height:1.5;text-align:center;text-decoration:none;box-sizing:border-box;">¿Quieres conocer la Solución Ideal para TI?<br><span style="font-size:19px;">Agenda TU Cita. ¡Hazlo YA! →</span><br><span style="font-size:13px;font-weight:600;">30 minutos. Gratuito. Sin Compromisos.</span></a>' +
      '<button type="button" id="maxx-btn-pdf" style="display:flex;align-items:center;justify-content:center;gap:8px;width:100%;padding:11px;border-radius:10px;border:1.5px solid #042C53;background:#fff;color:#042C53;font-size:13px;font-weight:700;cursor:pointer;margin-top:8px;box-sizing:border-box;">🖨️ Recibe TU Plan de Retiro en PDF</button>';

    var btnPdf = document.getElementById('maxx-btn-pdf');
    if (btnPdf) btnPdf.addEventListener('click', function() { maxxAbrirModalPDF(); });
  }

  // ---------- MODAL: Solicitud de PDF (contacto + toda la data del Cuestionario) ----------
  // IMPORTANTE (Javier): antes de que esto funcione en vivo, necesitas crear en HubSpot:
  // 1) Un formulario NUEVO (Marketing > Forms > Create) con SOLO estos campos: Nombre, Apellidos,
  //    Teléfono, Correo (los 4 ya existen como propiedades estándar de contacto, no hay que crearlos).
  // 2) Una propiedad de contacto NUEVA, tipo "Texto de varias líneas" (multi-line text),
  //    con el label exacto: "Detalle Cuestionario MAXX" (así el internal name sale limpio:
  //    detalle_cuestionario_maxx — evita el bug de nombres corruptos que ya vivimos antes).
  //    Agrégala a este mismo formulario nuevo (puede ser un campo oculto/hidden si quieres).
  // 3) Copia el Form GUID del formulario nuevo y pégalo abajo en MAXX_PDF_FORM_GUID.
  var MAXX_PDF_PORTAL_ID = '51441967';
  var MAXX_PDF_FORM_GUID = '56befb9b-6412-4b29-a1d2-51818a0f8697'; // conectado 28-jul-2026

  // ---------- Checador: consulta al Apps Script (Checador.gs) ANTES de enviar, para saber si
  // este correo ya recibió su PDF de "Solicitud de PDF" antes. Sustituye la protección débil
  // de localStorage (que cualquiera puede evadir borrando su navegador o usando otro dispositivo).
  // IMPORTANTE (Javier): pega aquí la URL de tu Checador publicado como Web App (termina en /exec).
  // La consigues en Apps Script: Implementar → Nueva implementación → tipo "Aplicación web".
  var MAXX_CHECADOR_URL = 'https://script.google.com/macros/s/AKfycbyvfnISVdcSjgfidTMCY0LiDyyBeqZnRKjSzLmedCkqJwaxyB_r465MTxMZQ1cT0FcI4A/exec';

  function maxxConsultarChecador(correo, tipo) {
    // Devuelve una Promise que SIEMPRE resuelve con { yaEnviado: true|false, error: true|false }.
    // Si el checador falla o no está configurado, resuelve con yaEnviado:false (falla "abierto"
    // — no bloquea al usuario por un problema técnico del checador; el pipeline en Apps Script
    // sigue siendo la última línea de defensa real contra duplicados, vía pdfEnviadoFecha).
    if (!MAXX_CHECADOR_URL || MAXX_CHECADOR_URL.indexOf('PENDIENTE') === 0) {
      return Promise.resolve({ yaEnviado: false, error: true });
    }
    var url = MAXX_CHECADOR_URL + '?correo=' + encodeURIComponent(correo) + '&tipo=' + encodeURIComponent(tipo);
    return fetch(url)
      .then(function(resp) { return resp.json(); })
      .then(function(data) { return { yaEnviado: !!data.yaEnviado, error: false }; })
      .catch(function() { return { yaEnviado: false, error: true }; });
  }

  function maxxMarcarChecador(correo, tipo) {
    // Avisa al checador AL INSTANTE que este correo ya recibió su PDF — no espera a que el
    // pipeline de fondo (que corre cada 15 min, o manual) lo detecte y lo marque después.
    // Es "fire and forget": no bloquea la UI ni afecta el flujo si falla (el pipeline de
    // fondo sigue siendo el respaldo que sí marca esto tarde o temprano de todas formas).
    if (!MAXX_CHECADOR_URL || MAXX_CHECADOR_URL.indexOf('PENDIENTE') === 0) return;
    var url = MAXX_CHECADOR_URL + '?correo=' + encodeURIComponent(correo) + '&tipo=' + encodeURIComponent(tipo) + '&accion=marcar';
    fetch(url).catch(function() { /* silencioso: el pipeline de fondo respalda esto */ });
  }

  // ---------- Datos del plan para el PDF (números ya calculados; el PDF solo los pinta) ----------
  function maxxPlanDatos(d, r, fondo) {
    var R = function(x) { return Math.round(x || 0); };
    var out = { elegida: window.maxxOpcion || '151', ops: {}, ded: {} };
    ['151', '185', '93'].forEach(function(op) {
      var g = maxxDesgloseFondo(d, fondo, op, r), ret = maxxRetiroOpcion(d, g, r);
      out.ops[op] = { bolsillo: R(g.bolsillo), sat: R(g.sat), rend: R(g.rendimientos), fondo: R(g.fondo),
                      retencion: R(ret.retencion), neto: R(ret.neto), ganancia: R(ret.neto - g.bolsillo) };
      if (op !== '93') {
        var ded = g.hoy.d151 + g.hoy.d185, limite = op === '151' ? g.hoy.tope151 : 152000;
        out.ded[op] = { ingresoAnual: R(g.ingresoAnual), ingresoNetoMes: d.tieneAfore !== 'S' ? R(d.ingresoActual) : 0,
                        limite: R(limite), aportAnual: R(g.aportAnual), deduce: R(ded),
                        isrSin: R(maxxISRAnual(g.ingresoAnual)), isrCon: R(maxxISRAnual(g.ingresoAnual - ded)), devolucion: R(g.hoy.devolucion) };
      }
    });
    var g0 = maxxDesgloseFondo(d, fondo, out.elegida, r), N = maxxPlazoPlan(g0.plazo), A = d.capacidadAhorro || 0, inf = d.inflacion;
    var aport18 = 12 * A + 6 * A * (1 + inf), gNeta = r.tasaSolucionNeta || 0;
    var cargos9 = maxxCargosRetiroTotal(9 * A, Math.max(0, 12 * N - 9), MAXX_UDI_HOY);
    out.plazo = N; out.edadFin = (d.edadActual || 0) + N; out.aport18 = R(aport18);
    out.pierde18 = 9 * A > 0 ? Math.min(1, cargos9 / (9 * A)) : 1;
    out.fondoParo = R(Math.min(g0.fondo, aport18 * Math.pow(1 + gNeta, Math.max(0, N - 1.5))));
    var b = maxxBono(d, N);
    out.bono = { pct: b.pct, A12: R(b.A12), B0: R(b.B0), neto: R(b.neto), sig: b.sig ? { mensual: R(b.sig.mensual), pct: b.sig.pct, monto: R(b.sig.monto) } : null };
    out.cancel = [];
    var anios = [];
    [2, Math.round(N / 4), Math.round(N / 2), Math.round(3 * N / 4)].forEach(function(t) { if (t >= 2 && t < N && anios.indexOf(t) === -1) anios.push(t); });
    anios.forEach(function(T) {
      var s = g0.serie[T], total = s.bolsillo + s.sat + s.rend;
      var ini = Math.min(total, aport18 * Math.pow(1 + gNeta, T - 1.5));
      var cargos = maxxCargosRetiroTotal(ini, 12 * (N - T), MAXX_UDI_HOY * Math.pow(1 + inf, T));
      var tras = (total - cargos) * 0.99;
      var imp = maxxImpuestoCancelacion(d, g0, T, tras, total);
      var dev = tras - imp;
      out.cancel.push({ T: T, edad: s.edad, total: R(total), devuelven: R(dev), pierdePct: Math.round(100 * (total - dev) / total) });
    });
    out.cubre = { total: R(r.necesidadTotal), pct: r.califCon };
    return out;
  }

  window.maxxConstruirDetalleJSON = maxxConstruirDetalleJSON;
  function maxxConstruirDetalleJSON() {
    var d = window.maxxData;
    var r = window.maxxUltimoResultado || {};
    var detalle = {
      edadActual: d.edadActual, genero: d.genero, edadRetiro: d.edadRetiro,
      montoDeseado: d.montoDeseado, capacidadAhorro: d.capacidadAhorro, aportacionConInflacion: true,
      tieneAfore: d.tieneAfore, aniosCotizando: d.aniosCotizando, sueldoBruto: d.sueldoBruto,
      ingresoActual: d.ingresoActual, ley73: d.ley73,
      conyugeApoya: d.conyugeApoya, conyugeEdadActual: d.conyugeEdadActual, conyugeAfore: d.conyugeAfore,
      conyugeAnios: d.conyugeAnios, conyugeSueldo: d.conyugeSueldo, conyugeIngreso: d.conyugeIngreso, conyugeLey73: d.conyugeLey73,
      tieneAhorros: d.tieneAhorros, montoAhorros: d.montoAhorros,
      casaPropia: d.casaPropia, valorCasa: d.valorCasa,
      otraFuente: d.otraFuente, montoOtraFuente: d.montoOtraFuente,
      inflacion: d.inflacion, tasaSolucion: d.tasaSolucion,
      fondoAlRetiro: d.fondoAlRetiro, pensionMensualAlRetiro: d.pensionMensualAlRetiro,
      califSin: r.califSin, califCon: r.califCon, necesidadTotal: r.necesidadTotal,
      pensionFondeada: r.pensionFondeada, ahorroFondeado: r.ahorroFondeado,
      costoAnualAplicado: r.costoAnualAplicado, tasaSolucionNeta: r.tasaSolucionNeta,
      tasaRealNetaCosto: r.tasaRealNetaCosto, esperanzaVida: r.esperanzaVida,
      plazoComprometido: r.plazoComprometido
    };
    try { detalle.plan = maxxPlanDatos(d, r, d.fondoAportaciones || 0); } catch (e) { /* el PDF sale igual, sin la sección del plan */ }
    return JSON.stringify(detalle);
  }

  function maxxModalHTML() {
    return '<div id="maxx-modal-pdf-overlay" style="display:none;position:fixed;inset:0;background:rgba(4,44,83,0.55);z-index:9999;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;font-family:Roboto,-apple-system,sans-serif;">' +
      '<div style="background:#fff;border-radius:14px;max-width:420px;width:100%;padding:22px;box-sizing:border-box;position:relative;">' +
        '<button type="button" id="maxx-modal-pdf-cerrar" style="position:absolute;top:10px;right:12px;border:none;background:transparent;font-size:20px;color:#5F5E5A;cursor:pointer;line-height:1;">×</button>' +
        '<div id="maxx-pdf-header-normal">' +
          '<div style="font-size:19px;font-weight:800;color:#042C53;margin-bottom:6px;line-height:1.3;">Recibe TU Plan de Retiro en PDF</div>' +
          '<div style="font-size:14px;color:#378ADD;font-weight:600;margin-bottom:16px;line-height:1.45;">Ya diste el primer paso hacia TU Destino.<br>Ahora dinos a dónde enviar TU resultado.</div>' +
        '</div>' +
        '<div style="margin-bottom:10px;"><input type="text" id="maxx-pdf-nombre" placeholder="Nombre" style="width:100%;padding:10px;border-radius:8px;border:1px solid #D3D1C7;font-size:14px;box-sizing:border-box;"></div>' +
        '<div style="margin-bottom:10px;"><input type="text" id="maxx-pdf-apellidos" placeholder="Apellidos" style="width:100%;padding:10px;border-radius:8px;border:1px solid #D3D1C7;font-size:14px;box-sizing:border-box;"></div>' +
        '<div style="margin-bottom:14px;"><input type="email" id="maxx-pdf-correo" placeholder="Correo" style="width:100%;padding:10px;border-radius:8px;border:1px solid #D3D1C7;font-size:14px;box-sizing:border-box;"></div>' +
        '<input type="text" id="maxx-pdf-empresa" name="empresa_web" autocomplete="off" tabindex="-1" style="position:absolute;left:-9999px;top:-9999px;" aria-hidden="true">' +
        '<div id="maxx-pdf-error" style="display:none;color:#C0392B;font-size:12px;margin-bottom:10px;"></div>' +
        '<button type="button" id="maxx-pdf-enviar" style="display:block;width:100%;padding:13px;border-radius:10px;border:none;background:#639922;color:#fff;font-size:14px;font-weight:800;cursor:pointer;font-family:inherit;">Enviarme el PDF →</button>' +
        '<div id="maxx-pdf-exito" style="display:none;">' +
          '<div style="font-size:20px;font-weight:800;color:#042C53;margin-bottom:8px;line-height:1.3;">¡YA lograste el primer paso! 🎉</div>' +
          '<div style="font-size:14px;color:#3D3B36;line-height:1.5;margin-bottom:2px;"><strong style="color:#042C53;">La visión de TU Futuro ya viaja hacia tu correo.</strong></div>' +
          '<div style="font-size:14px;color:#3D3B36;line-height:1.5;margin-bottom:10px;">Revisa tu bandeja de entrada y/o SPAM en los próximos minutos.</div>' +
          '<div style="font-size:14px;font-weight:700;color:#3B6D11;line-height:1.4;margin-bottom:2px;">Ya tienes TUS números.</div>' +
          '<div style="font-size:14px;font-weight:700;color:#3B6D11;line-height:1.4;margin-bottom:16px;">Ahora falta construir TU Destino con ellos.</div>' +
          '<a href="https://meetings.hubspot.com/javier-rowe-hoppenstedt?utm_source=pdf_exito&utm_medium=maxx_web&utm_campaign=calificacion" target="_blank" style="display:block;width:100%;padding:14px;border-radius:10px;border:none;background:#639922;color:#fff;font-size:15px;font-weight:800;cursor:pointer;line-height:1.4;text-align:center;text-decoration:none;box-sizing:border-box;">Agenda TU Cita. ¡Empieza HOY! →<br><span style="font-size:12px;font-weight:600;">30 minutos. Gratuito. Sin Compromisos.</span></a>' +
        '</div>' +
        '<div id="maxx-pdf-cta-repetido" style="display:none;">' +
          '<div style="font-size:21px;font-weight:800;color:#042C53;margin-bottom:8px;line-height:1.25;">¡YA lograste el primer paso! 🎉</div>' +
          '<div style="font-size:14px;color:#3D3B36;line-height:1.5;margin-bottom:2px;"><strong style="color:#042C53;">TU Plan de Retiro en PDF ya fue enviado a tu correo.</strong></div>' +
          '<div style="font-size:14px;color:#3D3B36;line-height:1.5;margin-bottom:2px;">Revisa tu bandeja de entrada y/o SPAM.</div>' +
          '<div style="font-size:13px;color:#5F5E5A;line-height:1.5;margin-bottom:10px;">Por seguridad, solo se envía <strong style="color:#042C53;">UNA vez por persona</strong> — este NO es un nuevo envío.</div>' +
          '<div style="font-size:16px;font-weight:700;color:#3B6D11;margin-bottom:16px;line-height:1.35;">Ahora es momento de mejorar TU Plan de Retiro y construir TU Destino.</div>' +
          '<div style="background:#EAF3DE;border-radius:10px;padding:14px;margin-bottom:16px;">' +
            '<div style="font-size:13px;color:#3B6D11;font-weight:700;line-height:1.6;">' +
              'a) YA tienes TUS números reales, no genéricos.<br>' +
              'b) YA sabes exactamente en dónde estás parado.<br>' +
              'c) Solo falta el paso que TODO lo cambia: platicarlo con MAXX.' +
            '</div>' +
          '</div>' +
          '<a href="https://meetings.hubspot.com/javier-rowe-hoppenstedt?utm_source=pdf_repetido&utm_medium=maxx_web&utm_campaign=calificacion" target="_blank" style="display:block;width:100%;padding:14px;border-radius:10px;border:none;background:#639922;color:#fff;font-size:15px;font-weight:800;cursor:pointer;line-height:1.4;text-align:center;text-decoration:none;box-sizing:border-box;">Agenda TU Cita. ¡Empieza HOY! →<br><span style="font-size:12px;font-weight:600;">30 minutos. Gratuito. Sin Compromisos.</span></a>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  window.maxxAbrirModalPDF = function() {
    if (!document.getElementById('maxx-modal-pdf-overlay')) {
      var wrapper = document.createElement('div');
      wrapper.innerHTML = maxxModalHTML();
      document.body.appendChild(wrapper.firstChild);
      maxxWireModalPDF();
    } else {
      // El modal ya existía (se abrió antes en esta sesión): reseteamos su estado visual
      // para que no quede atorado en "ya recibiste tu PDF" o en "¡Listo!" de una vez anterior.
      document.getElementById('maxx-pdf-header-normal').style.display = 'block';
      document.getElementById('maxx-pdf-nombre').parentElement.style.display = 'block';
      document.getElementById('maxx-pdf-apellidos').parentElement.style.display = 'block';
      document.getElementById('maxx-pdf-correo').parentElement.style.display = 'block';
      document.getElementById('maxx-pdf-cta-repetido').style.display = 'none';
      document.getElementById('maxx-pdf-exito').style.display = 'none';
      var btnReset = document.getElementById('maxx-pdf-enviar');
      btnReset.style.display = 'block';
      btnReset.disabled = false;
      btnReset.textContent = 'Enviarme el PDF →';
      document.getElementById('maxx-pdf-error').style.display = 'none';
    }
    window.maxxModalPdfAbiertoEn = Date.now();
    var overlay = document.getElementById('maxx-modal-pdf-overlay');
    overlay.style.display = 'flex';
  };

  function maxxCerrarModalPDF() {
    var overlay = document.getElementById('maxx-modal-pdf-overlay');
    if (overlay) overlay.style.display = 'none';
  }

  function maxxWireModalPDF() {
    document.getElementById('maxx-modal-pdf-cerrar').addEventListener('click', maxxCerrarModalPDF);
    document.getElementById('maxx-modal-pdf-overlay').addEventListener('click', function(e) {
      if (e.target.id === 'maxx-modal-pdf-overlay') maxxCerrarModalPDF();
    });

    document.getElementById('maxx-pdf-enviar').addEventListener('click', function() {
      var nombre = document.getElementById('maxx-pdf-nombre').value.trim();
      var apellidos = document.getElementById('maxx-pdf-apellidos').value.trim();
      var correo = document.getElementById('maxx-pdf-correo').value.trim();
      var trampa = document.getElementById('maxx-pdf-empresa').value.trim();
      var errEl = document.getElementById('maxx-pdf-error');

      var tiempoTranscurrido = Date.now() - (window.maxxModalPdfAbiertoEn || 0);
      if (trampa || tiempoTranscurrido < 2000) {
        document.getElementById('maxx-pdf-enviar').style.display = 'none';
        document.getElementById('maxx-pdf-exito').style.display = 'block';
        return;
      }

      var correoValido = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo);
      if (!nombre || !apellidos || !correoValido) {
        errEl.style.display = 'block';
        errEl.textContent = '⚠ Completa todos los campos con un correo válido.';
        return;
      }

      errEl.style.display = 'none';

      var btn = document.getElementById('maxx-pdf-enviar');
      btn.disabled = true;
      btn.textContent = 'Verificando...';

      // Antes de enviar nada a HubSpot, le preguntamos al Checador si este correo ya
      // recibió su PDF antes (tipo "pdf" — separado del registro de Calificación Financiera).
      maxxConsultarChecador(correo, 'pdf').then(function(resultadoChecador) {
        if (resultadoChecador.yaEnviado) {
          // Ya lo recibió antes: NO se envía nada a HubSpot. Se muestra el CTA a la Cita.
          document.getElementById('maxx-pdf-header-normal').style.display = 'none';
          document.getElementById('maxx-pdf-nombre').parentElement.style.display = 'none';
          document.getElementById('maxx-pdf-apellidos').parentElement.style.display = 'none';
          document.getElementById('maxx-pdf-correo').parentElement.style.display = 'none';
          btn.style.display = 'none';
          document.getElementById('maxx-pdf-cta-repetido').style.display = 'block';
          return;
        }

        // No lo ha recibido (o el Checador no pudo responder, y fallamos "abierto"): procede normal.
        btn.textContent = 'Enviando...';

        var payload = {
          fields: [
            { objectTypeId: '0-1', name: 'firstname', value: nombre },
            { objectTypeId: '0-1', name: 'lastname', value: apellidos },
            { objectTypeId: '0-1', name: 'email', value: correo },
            { objectTypeId: '0-1', name: 'detalle_cuestionario_maxx', value: maxxConstruirDetalleJSON() }
          ],
          context: { pageUri: window.location.href, pageName: document.title }
        };

        fetch('https://api.hsforms.com/submissions/v3/integration/submit/' + MAXX_PDF_PORTAL_ID + '/' + MAXX_PDF_FORM_GUID, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        }).then(function(resp) {
          if (!resp.ok) throw new Error('submit failed');
          // Aviso instantáneo al checador — no esperamos al pipeline de fondo.
          maxxMarcarChecador(correo, 'pdf');
          document.getElementById('maxx-pdf-enviar').style.display = 'none';
          document.getElementById('maxx-pdf-exito').style.display = 'block';
        }).catch(function() {
          btn.disabled = false;
          btn.textContent = 'Enviarme el PDF →';
          errEl.style.display = 'block';
          errEl.textContent = '⚠ Algo falló. Intenta de nuevo en un momento.';
        });
      });
    });
  }


  function renderPlaceholder(panelId, titulo) {
    var el = document.getElementById(panelId);
    el.innerHTML = '<div style="font-size:15px;color:#5F5E5A;font-weight:700;letter-spacing:0.5px;">🔒 ' + titulo + '</div>';
  }
  renderPlaceholder('maxx-panel-grafica', 'GRÁFICA · ACUMULACIÓN Y DESACUMULACIÓN');
  renderPlaceholder('maxx-panel-5', 'SECCIÓN III · RESULTADOS');
  renderPlaceholder('maxx-panel-califn1', 'SIN TU Propuesta de Aportaciones');
  renderPlaceholder('maxx-panel-califn2', 'CON TU Propuesta de Aportaciones');
  renderPlaceholder('maxx-panel-cta', 'AGENDA TU CITA');
  renderPlaceholder('maxx-panel-indicadores', 'Indicadores Financieros');
  renderPlaceholder('maxx-panel-apoyo', 'Apoyo de tu cónyuge');

  // ---------- Inicializar ----------
  maxxCargarConfig(MAXX_CONFIG_URL).then(function(resultado) {
    var cfg = resultado.config.parametros;
    if (cfg.uma_diaria) { MAXX_UMA_MENSUAL = cfg.uma_diaria * 30.4; MAXX_TOPE_25_UMA = 25 * MAXX_UMA_MENSUAL; }
    if (cfg.descuento_salarial_bloque) MAXX_DESCUENTO_SALARIAL_BLOQUE = cfg.descuento_salarial_bloque;
    if (cfg.pmg_ley73) MAXX_PMG_LEY73 = cfg.pmg_ley73;
    if (cfg.pmg_ley97) MAXX_PMG_LEY97 = cfg.pmg_ley97;
    if (cfg.semanas_min_ley97_2026) MAXX_SEMANAS_MIN_LEY97 = cfg.semanas_min_ley97_2026;
    window.maxxConfigFuente = resultado.fuente;

    renderPanel1();
    renderPanelEsencial(false);
    window.maxxSetGenero(window.maxxData.genero);
  });
