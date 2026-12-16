/** Defines chart reader text fields for en, de, and es. */

import { createTranslator, resolveLocale, type LocaleOptions } from './locale.js';

const catalogs = {
  en: {
    "Chart": "Chart",
    "Chart legend": "Chart legend",
    "Heatmap": "Heatmap",
    "Spatial scatter plot": "Spatial scatter plot",
    "Price chart": "Price chart",
    "Visible series: {names}.": "Visible series: {names}.",
    "No visible series.": "No visible series.",
    "Columns: {columns}. Rows: {rows}.": "Columns: {columns}. Rows: {rows}.",
    "Use Left and Right to read values, Home and End to jump, and Escape to clear.": "Use Left and Right to read values, Home and End to jump, and Escape to clear.",
    "Open {open}, high {high}, low {low}, close {close}.": "Open {open}, high {high}, low {low}, close {close}.",
  },
  de: {
    "Chart": "Diagramm",
    "Chart legend": "Diagrammlegende",
    "Heatmap": "Heatmap",
    "Spatial scatter plot": "Räumliches Streudiagramm",
    "Price chart": "Kursdiagramm",
    "Visible series: {names}.": "Sichtbare Datenreihen: {names}.",
    "No visible series.": "Keine sichtbaren Datenreihen.",
    "Columns: {columns}. Rows: {rows}.": "Spalten: {columns}. Zeilen: {rows}.",
    "Use Left and Right to read values, Home and End to jump, and Escape to clear.": "Mit den Pfeiltasten links und rechts Werte lesen, mit Pos1 und Ende springen, mit Escape die Auswahl aufheben.",
    "Open {open}, high {high}, low {low}, close {close}.": "Eröffnung {open}, Hoch {high}, Tief {low}, Schluss {close}.",
  },
  es: {
    "Chart": "Gráfico",
    "Chart legend": "Leyenda del gráfico",
    "Heatmap": "Mapa de calor",
    "Spatial scatter plot": "Diagrama de dispersión espacial",
    "Price chart": "Gráfico de precios",
    "Visible series: {names}.": "Series visibles: {names}.",
    "No visible series.": "No hay series visibles.",
    "Columns: {columns}. Rows: {rows}.": "Columnas: {columns}. Filas: {rows}.",
    "Use Left and Right to read values, Home and End to jump, and Escape to clear.": "Use las flechas izquierda y derecha para leer valores, Inicio y Fin para saltar y Escape para borrar la selección.",
    "Open {open}, high {high}, low {low}, close {close}.": "Apertura {open}, máximo {high}, mínimo {low}, cierre {close}.",
  },
  fr: {
    "Chart": "Graphique",
    "Chart legend": "Légende du graphique",
    "Heatmap": "Carte de chaleur",
    "Spatial scatter plot": "Nuage de points spatial",
    "Price chart": "Graphique des prix",
    "Visible series: {names}.": "Séries visibles : {names}.",
    "No visible series.": "Aucune série visible.",
    "Columns: {columns}. Rows: {rows}.": "Colonnes : {columns}. Lignes : {rows}.",
    "Use Left and Right to read values, Home and End to jump, and Escape to clear.": "Utilisez les flèches gauche et droite pour lire les valeurs, Début et Fin pour vous déplacer et Échap pour effacer la sélection.",
    "Open {open}, high {high}, low {low}, close {close}.": "Ouverture {open}, plus haut {high}, plus bas {low}, clôture {close}.",
  },
  zh: {
    "Chart": "图表",
    "Chart legend": "图例",
    "Heatmap": "热力图",
    "Spatial scatter plot": "空间散点图",
    "Price chart": "价格图",
    "Visible series: {names}.": "可见序列：{names}。",
    "No visible series.": "没有可见序列。",
    "Columns: {columns}. Rows: {rows}.": "列数：{columns}。行数：{rows}。",
    "Use Left and Right to read values, Home and End to jump, and Escape to clear.": "使用左右方向键读取数值，使用 Home 和 End 跳转，使用 Escape 清除选择。",
    "Open {open}, high {high}, low {low}, close {close}.": "开盘 {open}，最高 {high}，最低 {low}，收盘 {close}。",
  }
};

export function chartReaderText(options: LocaleOptions) {
  return createTranslator(options.locale, options.messages, catalogs);
}

export function describeChartSeries(options: LocaleOptions, series: readonly { name: string; visible?: boolean }[]) {
  const t = chartReaderText(options);
  const names = series.filter(item => item.visible !== false).map(item => item.name);
  return names.length ? t('Visible series: {names}.', {
    names: names.join(resolveLocale(options.locale).language === 'zh' ? '、' : ', '),
  }) : t('No visible series.');
}
