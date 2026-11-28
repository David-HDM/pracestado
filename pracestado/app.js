const map = L.map('map').setView([23.6345, -102.5528], 5);
map.zoomControl.setPosition('bottomright');

L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  attribution: '&copy; OpenStreetMap contributors'
}).addTo(map);

const yearSelect = document.getElementById('year-select');
const detailTitle = document.getElementById('detail-title');
const detailHint = document.getElementById('detail-hint');
const detailValue = document.getElementById('detail-value');
const detailCaption = document.getElementById('detail-caption');
const hospitalToggle = document.getElementById('hospital-toggle');
let stateLayer;
let hospitalLayer;
let selectedFeature;

function parseCSV(textoCSV) {
  const lineas = textoCSV.trim().split(/\r?\n/);
  const separador = lineas[0].includes(';') ? ';' : ',';
  const encabezados = lineas[0].split(separador).map(h => h.trim());

  return lineas.slice(1).map(linea => {
    const valores = linea.split(separador).map(v => v.trim());
    const fila = {};
    encabezados.forEach((col, i) => {
      fila[col] = valores[i];
    });
    return fila;
  });
}

function getColor(valor) {
  if (!Number.isFinite(valor)) return '#e5e7eb';
  if (valor >= 11) return '#155eef';
  if (valor >= 10) return '#528bff';
  if (valor >= 9) return '#84adff';
  if (valor >= 8) return '#b2ccff';
  return '#d1e0ff';
}

function estiloEstado(feature) {
  const valor = Number(feature.properties[`anio_${yearSelect.value}`]);
  return {
    fillColor: getColor(valor),
    weight: 1,
    opacity: 1,
    color: '#ffffff',
    fillOpacity: 0.82
  };
}

function formatoValor(valor) {
  return Number.isFinite(valor)
    ? new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 }).format(valor)
    : 'Sin dato';
}

function mostrarDetalle(feature) {
  const { estado } = feature.properties;
  const valor = Number(feature.properties[`anio_${yearSelect.value}`]);
  detailTitle.textContent = estado || 'Estado seleccionado';
  detailHint.hidden = true;
  detailValue.hidden = false;
  detailValue.textContent = formatoValor(valor);
  detailCaption.hidden = false;
  detailCaption.textContent = Number.isFinite(valor)
    ? `años de escolaridad en ${yearSelect.value}`
    : `No hay datos disponibles para ${yearSelect.value}.`;
}

function mostrarDetalleHospital(hospital) {
  selectedFeature = null;
  stateLayer.eachLayer(layer => stateLayer.resetStyle(layer));
  detailTitle.textContent = hospital.nombre;
  detailHint.hidden = true;
  detailValue.hidden = true;
  detailCaption.hidden = false;
  detailCaption.textContent = [hospital.ciudad, hospital.estado].filter(Boolean).join(' · ');
}

function crearContenidoTooltip(feature) {
  const contenido = document.createElement('div');
  contenido.className = 'map-tooltip';
  const nombre = document.createElement('strong');
  nombre.textContent = feature.properties.estado || 'Estado';
  const valor = document.createElement('span');
  valor.textContent = `${formatoValor(Number(feature.properties[`anio_${yearSelect.value}`]))} años · ${yearSelect.value}`;
  contenido.append(nombre, valor);
  return contenido;
}

function crearTooltipHospital(hospital) {
  const contenido = document.createElement('div');
  contenido.className = 'map-tooltip';
  const nombre = document.createElement('strong');
  nombre.textContent = hospital.nombre;
  const ubicacion = document.createElement('span');
  ubicacion.textContent = [hospital.ciudad, hospital.estado].filter(Boolean).join(' · ');
  contenido.append(nombre, ubicacion);
  return contenido;
}

function crearIconoHospital() {
  return L.divIcon({
    className: 'hospital-marker',
    html: '<span aria-hidden="true"></span>',
    iconSize: [24, 24],
    iconAnchor: [12, 12]
  });
}

function crearCapaHospitales(geojson) {
  const capa = L.markerClusterGroup({
    chunkedLoading: true,
    maxClusterRadius: 42,
    showCoverageOnHover: false,
    spiderfyOnMaxZoom: true,
    iconCreateFunction: cluster => {
      const count = cluster.getChildCount();
      const size = count < 10 ? 'small' : count < 100 ? 'medium' : 'large';
      return L.divIcon({
        html: `<span>${count}</span>`,
        className: `hospital-cluster hospital-cluster-${size}`,
        iconSize: L.point(42, 42)
      });
    }
  });

  geojson.features.forEach((feature, index) => {
    const coordinates = feature.geometry && feature.geometry.coordinates;
    const [longitude, latitude] = Array.isArray(coordinates) ? coordinates : [];
    const properties = feature.properties || {};
    const geometryType = feature.geometry && feature.geometry.type;
    const hospital = {
      nombre: String(properties.nombre || '').trim(),
      ciudad: String(properties.ciudad || '').trim(),
      estado: String(properties.estado || '').trim()
    };

    if (
      geometryType !== 'Point' ||
      !Number.isFinite(longitude) ||
      !Number.isFinite(latitude) ||
      longitude < -180 || longitude > 180 ||
      latitude < -90 || latitude > 90 ||
      !hospital.nombre
    ) {
      throw new Error(`El hospital en la posición ${index + 1} tiene datos inválidos.`);
    }

    const marker = L.marker([latitude, longitude], {
      title: hospital.nombre,
      alt: hospital.nombre,
      icon: crearIconoHospital()
    });
    marker.bindTooltip(crearTooltipHospital(hospital), {
      className: 'state-tooltip',
      direction: 'top'
    });
    marker.on('click', () => mostrarDetalleHospital(hospital));
    capa.addLayer(marker);
  });

  return capa;
}

function alCadaEstado(feature, layer) {
  layer.bindTooltip(crearContenidoTooltip(feature), {
    className: 'state-tooltip',
    direction: 'top',
    sticky: true
  });

  layer.on({
    mouseover: event => {
      event.target.setStyle({ weight: 2.5, color: '#172b4d', fillOpacity: 1 });
      event.target.bringToFront();
    },
    mouseout: event => {
      stateLayer.resetStyle(event.target);
      if (selectedFeature === feature) {
        event.target.setStyle({ weight: 2.5, color: '#172b4d' });
      }
    },
    click: () => {
      selectedFeature = feature;
      stateLayer.eachLayer(state => stateLayer.resetStyle(state));
      layer.setStyle({ weight: 2.5, color: '#172b4d', fillOpacity: 1 });
      mostrarDetalle(feature);
    }
  });
}

async function iniciarMapa() {
  const [resGeo, resCsv, resHospitales] = await Promise.all([
    fetch('./data/estados.geo.json'),
    fetch('./data/escolaridad_limpio.csv'),
    fetch('./data/hospitales_mexico.geojson')
  ]);

  if (!resGeo.ok || !resCsv.ok || !resHospitales.ok) {
    throw new Error('No fue posible cargar los datos del mapa.');
  }

  const [geojson, hospitalesGeojson] = await Promise.all([
    resGeo.json(),
    resHospitales.json()
  ]);
  const csvTexto = await resCsv.text();
  const filas = parseCSV(csvTexto);

  const datosPorClave = {};
  for (const fila of filas) {
    const clave = String(fila.cve_ent || '').trim().padStart(2, '0');
    datosPorClave[clave] = {
      estado: fila.estado,
      anio_2010: Number(fila['2010']),
      anio_2015: Number(fila['2015']),
      anio_2020: Number(fila['2020']),
      anio_2025: Number(fila['2025'])
    };
  }

  geojson.features.forEach(feature => {
    const props = feature.properties || {};
    const clave = String(props.CVE_ENT ?? props.CVEGEO ?? '').trim().slice(0, 2).padStart(2, '0');
    const info = datosPorClave[clave];

    if (info) {
      feature.properties = {
        ...props,
        cve_ent: clave,
        estado: info.estado || props.NOMGEO,
        anio_2010: info.anio_2010,
        anio_2015: info.anio_2015,
        anio_2020: info.anio_2020,
        anio_2025: info.anio_2025
      };
    }
  });

  stateLayer = L.geoJSON(geojson, {
    style: estiloEstado,
    onEachFeature: alCadaEstado
  }).addTo(map);
  hospitalLayer = crearCapaHospitales(hospitalesGeojson).addTo(map);

  hospitalToggle.addEventListener('change', () => {
    if (hospitalToggle.checked) {
      hospitalLayer.addTo(map);
    } else {
      map.removeLayer(hospitalLayer);
    }
  });

  yearSelect.addEventListener('change', () => {
    stateLayer.setStyle(estiloEstado);
    stateLayer.eachLayer(layer => {
      layer.setTooltipContent(crearContenidoTooltip(layer.feature));
    });
    if (selectedFeature) {
      stateLayer.eachLayer(layer => {
        if (layer.feature === selectedFeature) {
          layer.setStyle({ weight: 2.5, color: '#172b4d' });
        }
      });
    }
    if (selectedFeature) mostrarDetalle(selectedFeature);
  });
}

iniciarMapa().catch(error => {
  console.error('Error al iniciar el mapa:', error);
  detailTitle.textContent = 'No se pudo cargar el mapa';
  detailHint.textContent = 'Verifica la conexión y vuelve a intentarlo.';
});