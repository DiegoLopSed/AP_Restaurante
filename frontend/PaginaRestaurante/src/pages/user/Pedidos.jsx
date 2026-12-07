import { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import styles from '../../assets/css/ManagerDashboard.module.css';
import pedidoStyles from '../../assets/css/UserPedidos.module.css';
import Table from '../../components/Table';
import { useAvisoSistema } from '../../components/AvisoSistema';
import { PlusIcon, MinusIcon, TrashIcon, ArrowLeftIcon, PrinterIcon, TruckIcon } from '@heroicons/react/24/outline';
import { useAuth } from '../../contexts/AuthContext';
import { esUsuarioRepartidor } from '../../lib/colaboradorRoles';
import {
  fetchPedidosActivos,
  fetchRepartidoresEnvio,
  createPedido,
  addProductoAPedido,
  fetchLineasPedido,
  updateCantidadLineaPedido,
  removeProductoDePedido,
  finalizarPedido,
  eliminarPedido,
  enviarComandaImpresoraRed,
  updatePedidoEnvio,
  updatePedidoMetodoPago,
  updatePedidoPagosDivididos,
} from '../../services/pedidos';
import { fetchCategorias } from '../../services/categorias';
import { fetchProductos } from '../../services/productos';
import {
  imprimirComandaPedido,
  getAutoImprimirAlAgregar,
  setAutoImprimirAlAgregar,
  getImprimirPorRedTermica,
  setImprimirPorRedTermica,
} from '../../services/impresionComanda';

const METODOS_PAGO_OPCIONES = [
  { id: 1, label: 'Efectivo' },
  { id: 2, label: 'Tarjeta' },
  { id: 3, label: 'Transferencia' },
];

const CONFIRMAR_ENTREGA_TEXTO = 'TERMINAR';
const CONFIRMAR_FINALIZAR_MESERO_TEXTO = 'FINALIZAR';
const CONFIRMAR_ELIMINAR_TEXTO = 'ELIMINAR';

function textoConfirmacionRequerido(accion, esRepartidor) {
  if (accion === 'eliminar') return CONFIRMAR_ELIMINAR_TEXTO;
  return esRepartidor ? CONFIRMAR_ENTREGA_TEXTO : CONFIRMAR_FINALIZAR_MESERO_TEXTO;
}

function tituloModalConfirmacion(accion, esRepartidor) {
  if (accion === 'eliminar') return 'Confirmar eliminación';
  return esRepartidor ? 'Confirmar entrega' : 'Confirmar finalización';
}

function mensajeModalConfirmacion(accion, esRepartidor, nombreCliente) {
  const cliente = nombreCliente || 'Cliente';
  if (accion === 'eliminar') {
    return {
      cliente,
      textoRequerido: CONFIRMAR_ELIMINAR_TEXTO,
      descripcion: 'Esta acción no se puede deshacer.',
      verbo: 'eliminar el pedido de',
    };
  }
  if (esRepartidor) {
    return {
      cliente,
      textoRequerido: CONFIRMAR_ENTREGA_TEXTO,
      descripcion: null,
      verbo: 'terminar la entrega de',
    };
  }
  return {
    cliente,
    textoRequerido: CONFIRMAR_FINALIZAR_MESERO_TEXTO,
    descripcion: null,
    verbo: 'finalizar el pedido de',
  };
}

function etiquetaBotonConfirmacion(accion, esRepartidor, busy) {
  if (busy) {
    if (accion === 'eliminar') return 'Eliminando…';
    return esRepartidor ? 'Terminando…' : 'Finalizando…';
  }
  if (accion === 'eliminar') return 'Eliminar pedido';
  return esRepartidor ? 'Terminar pedido' : 'Finalizar pedido';
}

function nombreMetodoPagoPorId(id) {
  const found = METODOS_PAGO_OPCIONES.find((m) => m.id === Number(id));
  return found?.label ?? 'Otro';
}

function etiquetaMetodoPago(pedido) {
  const n = pedido?.metodo_pago_nombre;
  if (n != null && String(n).trim() !== '') {
    return String(n).trim();
  }
  return nombreMetodoPagoPorId(pedido?.id_metodo_pago);
}

function etiquetaPagoPedido(pedido) {
  if (Number(pedido?.pago_dividido) === 1 && Array.isArray(pedido?.pagos) && pedido.pagos.length > 0) {
    return pedido.pagos
      .filter((p) => Number(p.monto) > 0)
      .map(
        (p) =>
          `${p.nombre_metodo || nombreMetodoPagoPorId(p.id_metodo_pago)} $${Number(p.monto || 0).toFixed(2)}`
      )
      .join(' · ');
  }
  return etiquetaMetodoPago(pedido);
}

function formatearEntrada(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('es-MX', {
      dateStyle: 'short',
      timeStyle: 'short',
    });
  } catch {
    return '—';
  }
}

/** Referencia temporal del pedido: `created_at` (tabla pedido); respaldo por compatibilidad. */
function instantePedidoParaAntiguedad(pedido) {
  const v = pedido?.created_at ?? pedido?.hora_entrada;
  if (v == null || String(v).trim() === '') return null;
  return v;
}

/** Minutos transcurridos desde el instante dado hasta ahora; null si no aplica. */
function minutosDesdeInstante(iso) {
  if (iso == null || String(iso).trim() === '') return null;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return null;
  const diffMs = Date.now() - t;
  if (diffMs < 0) return 0;
  return Math.floor(diffMs / 60000);
}

/**
 * Verde: hasta 30 min · Amarillo: 31–50 min · Rojo: 51+ min
 * (tiempo desde `created_at` del pedido)
 */
function claseCardPorAntiguedadPedido(pedido, stylesModule) {
  const m = minutosDesdeInstante(instantePedidoParaAntiguedad(pedido));
  if (m === null) return '';
  if (m <= 30) return stylesModule.clientCardFresh;
  if (m <= 50) return stylesModule.clientCardWarning;
  return stylesModule.clientCardUrgent;
}

function nombreRepartidorLabel(p) {
  const n = (p?.nombre_repartidor || '').trim();
  return n || '—';
}

function lineaEntregaPedido(p) {
  const idRep = Number(p?.id_colaborador_repartidor);
  if (!idRep) {
    return { modo: 'pickup', texto: 'Pick up · recoger en local' };
  }
  const costo = Number(p?.costo_envio ?? 0).toFixed(2);
  return {
    modo: 'envio',
    texto: `Envío · ${nombreRepartidorLabel(p)} · $${costo}`,
  };
}

function etiquetaComandaDelDia(p) {
  const n = Number(p?.numero_comanda_dia ?? 0);
  if (!n) return '';
  return `Comanda #${n} del día`;
}

function etiquetaAntiguedadPedido(pedido) {
  const ref = instantePedidoParaAntiguedad(pedido);
  const m = minutosDesdeInstante(ref);
  if (m === null) return 'Sin fecha de registro del pedido';
  if (m <= 30) return `Desde registro: ${m} min (reciente)`;
  if (m <= 50) return `Desde registro: ${m} min (revisar)`;
  return `Desde registro: ${m} min (urgente)`;
}

function normalizarBusqueda(texto) {
  return String(texto ?? '').trim().toLowerCase();
}

/** Coincidencia exacta por id_pedido; si no hay exacta, ids que contengan el texto. */
function filtrarPedidosPorId(pedidos, query) {
  const q = String(query ?? '').trim();
  if (!q) return pedidos;
  const exactos = pedidos.filter((p) => String(p.id_pedido) === q);
  if (exactos.length > 0) return exactos;
  return pedidos.filter((p) => String(p.id_pedido).includes(q));
}

/** Repartidor: solo pedidos con id_colaborador_repartidor igual al colaborador autenticado. */
function filtrarPedidosPorRepartidor(pedidos, idColaborador) {
  const id = Number(idColaborador);
  if (!id) return [];
  return pedidos.filter((p) => Number(p.id_colaborador_repartidor) === id);
}

function productoCoincideNombre(prod, queryNorm) {
  if (!queryNorm) return true;
  return String(prod?.nombre ?? '')
    .toLowerCase()
    .includes(queryNorm);
}

const UserPedidos = () => {
  const { usuario } = useAuth();
  const { avisar, confirmar, avisoModal } = useAvisoSistema();
  const [pedidos, setPedidos] = useState([]);
  const [loadingPedidos, setLoadingPedidos] = useState(true);
  const [errorPedidos, setErrorPedidos] = useState('');
  const [modalNuevoPedido, setModalNuevoPedido] = useState(false);
  const [pedidoResumenModal, setPedidoResumenModal] = useState(null);
  const [modalEdicionAbierto, setModalEdicionAbierto] = useState(false);
  const [modalPedidoBusy, setModalPedidoBusy] = useState(false);
  const [formPedido, setFormPedido] = useState({
    nombre_cliente: '',
    notas: '',
    id_metodo_pago: 1,
    tipo_entrega: 'pickup',
    id_colaborador_repartidor: '',
    costo_envio: '',
  });
  const [repartidoresOpciones, setRepartidoresOpciones] = useState([]);
  const [loadingRepartidores, setLoadingRepartidores] = useState(false);
  const [finalizarRepartidorId, setFinalizarRepartidorId] = useState('');
  const [finalizarConNota, setFinalizarConNota] = useState(false);
  const [finalizarMetodoPagoId, setFinalizarMetodoPagoId] = useState('1');
  const [formEnvioEdicion, setFormEnvioEdicion] = useState({
    tipo_entrega: 'pickup',
    id_colaborador_repartidor: '',
    costo_envio: '',
    notas: '',
  });
  const [guardandoEnvioEdicion, setGuardandoEnvioEdicion] = useState(false);
  const [idMetodoPagoEdicion, setIdMetodoPagoEdicion] = useState(1);
  const [modoPagoEdicion, setModoPagoEdicion] = useState('unico');
  const [montosPagoEdicion, setMontosPagoEdicion] = useState({ 1: '', 2: '', 3: '' });
  const [guardandoMetodoPagoEdicion, setGuardandoMetodoPagoEdicion] = useState(false);
  const [pedidoEdicion, setPedidoEdicion] = useState(null);
  const [lineasPedido, setLineasPedido] = useState([]);
  const [loadingLineas, setLoadingLineas] = useState(false);
  const [lineaBusyKey, setLineaBusyKey] = useState('');
  const [cantidadCatalogo, setCantidadCatalogo] = useState({});
  const [categorias, setCategorias] = useState([]);
  const [productos, setProductos] = useState([]);
  /** 'categorias' | 'productos' — flujo del menú para agregar al pedido */
  const [catalogoPaso, setCatalogoPaso] = useState('categorias');
  const [categoriaMenuSeleccionada, setCategoriaMenuSeleccionada] = useState(null);
  const [autoImprimirAlAgregar, setAutoImprimirAlAgregarState] = useState(() =>
    getAutoImprimirAlAgregar()
  );
  const [imprimirRedTermica, setImprimirRedTermicaState] = useState(() => getImprimirPorRedTermica());
  const [filtroIdPedido, setFiltroIdPedido] = useState('');
  const [filtroNombreProducto, setFiltroNombreProducto] = useState('');
  const [modalConfirmacionAccion, setModalConfirmacionAccion] = useState(null);
  const [confirmacionAccionTexto, setConfirmacionAccionTexto] = useState('');
  const [lineasResumenModal, setLineasResumenModal] = useState([]);
  const [loadingLineasResumen, setLoadingLineasResumen] = useState(false);

  const seleccionRef = useRef(null);
  const prevFiltroProductoRef = useRef('');
  useEffect(() => {
    seleccionRef.current = pedidoEdicion?.id_pedido ?? null;
  }, [pedidoEdicion?.id_pedido]);

  const nombreMesero = usuario ? `${usuario.nombre} ${usuario.apellido}` : 'Mesero';
  const esRepartidor = useMemo(() => esUsuarioRepartidor(usuario), [usuario]);

  const onToggleAutoImprimirAlAgregar = useCallback((e) => {
    const activo = e.target.checked;
    setAutoImprimirAlAgregarState(activo);
    setAutoImprimirAlAgregar(activo);
  }, []);

  const onToggleImprimirRedTermica = useCallback((e) => {
    const activo = e.target.checked;
    setImprimirRedTermicaState(activo);
    setImprimirPorRedTermica(activo);
  }, []);

  const loadPedidos = useCallback(async () => {
    setLoadingPedidos(true);
    setErrorPedidos('');
    try {
      const data = await fetchPedidosActivos();
      setPedidos(data);
      return data;
    } catch (e) {
      setErrorPedidos(e?.message || 'Error al cargar pedidos activos');
      return [];
    } finally {
      setLoadingPedidos(false);
    }
  }, []);

  const handleImprimirComanda = useCallback(
    async (pedido, lineasPrecargadas) => {
      if (esRepartidor) return;
      if (!pedido?.id_pedido) return;
      try {
        const pedidosActualizados = await loadPedidos();
        const pedidoActualizado =
          pedidosActualizados.find((p) => p.id_pedido === pedido.id_pedido) || pedido;

        if (getImprimirPorRedTermica()) {
          await enviarComandaImpresoraRed(pedido.id_pedido);
          return;
        }
        const lineas =
          lineasPrecargadas != null
            ? lineasPrecargadas
            : await fetchLineasPedido(pedido.id_pedido);
        const ok = await imprimirComandaPedido({
          pedido: pedidoActualizado,
          lineas,
          nombreMesero,
        });
        if (!ok) {
          void avisar('No se pudo abrir el diálogo de impresión. Revisa el bloqueador de ventanas.');
        }
      } catch (err) {
        void avisar(err?.message || 'No se pudo imprimir la comanda');
      }
    },
    [loadPedidos, nombreMesero, esRepartidor]
  );

  const cerrarModalResumen = useCallback(() => {
    setModalEdicionAbierto(false);
    setPedidoEdicion(null);
    setPedidoResumenModal(null);
    setModalConfirmacionAccion(null);
    setConfirmacionAccionTexto('');
    setLineasResumenModal([]);
  }, []);

  const cerrarModalEdicion = useCallback(() => {
    setModalEdicionAbierto(false);
  }, []);

  const refrescarPedidoYLineas = useCallback(
    async (idPedido) => {
      const data = await loadPedidos();
      if (seleccionRef.current !== idPedido) {
        return { actualizado: null, lineas: [] };
      }
      const actualizado = data.find((p) => p.id_pedido === idPedido);
      setPedidoEdicion((prev) =>
        prev?.id_pedido === idPedido && actualizado ? actualizado : prev
      );
      setPedidoResumenModal((m) =>
        m?.id_pedido === idPedido && actualizado ? actualizado : m
      );
      if (!actualizado) {
        setLineasPedido([]);
        return { actualizado: null, lineas: [] };
      }
      let lineas = [];
      try {
        lineas = await fetchLineasPedido(idPedido);
        if (seleccionRef.current !== idPedido) {
          return { actualizado: null, lineas: [] };
        }
        setLineasPedido(lineas);
      } catch {
        if (seleccionRef.current === idPedido) {
          setLineasPedido([]);
        }
      }
      return { actualizado, lineas };
    },
    [loadPedidos]
  );

  /** Fuerza re-render cada 30s para actualizar colores por antigüedad del pedido */
  const [antiguedadTick, setAntiguedadTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setAntiguedadTick((n) => n + 1), 30000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    loadPedidos();
    if (esRepartidor) return undefined;
    (async () => {
      try {
        const [cats, prods] = await Promise.all([
          fetchCategorias({ tipo: 'producto' }),
          fetchProductos(),
        ]);
        setCategorias(cats);
        setProductos(prods.filter((p) => Number(p.estatus) === 1));
      } catch (e) {
        // eslint-disable-next-line no-console
        console.error(e);
      }
    })();
    return undefined;
  }, [loadPedidos, esRepartidor]);

  useEffect(() => {
    const id = pedidoResumenModal?.id_pedido;
    if (!id || !esRepartidor) {
      setLineasResumenModal([]);
      return undefined;
    }
    let cancelled = false;
    setLoadingLineasResumen(true);
    (async () => {
      try {
        const lineas = await fetchLineasPedido(id);
        if (!cancelled) setLineasResumenModal(lineas);
      } catch (e) {
        if (!cancelled) {
          setLineasResumenModal([]);
          void avisar(e?.message || 'No se pudieron cargar los productos del pedido');
        }
      } finally {
        if (!cancelled) setLoadingLineasResumen(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pedidoResumenModal?.id_pedido, esRepartidor]);

  useEffect(() => {
    const id = pedidoEdicion?.id_pedido;
    if (!id) {
      setLineasPedido([]);
      return;
    }
    let cancelled = false;
    setLoadingLineas(true);
    (async () => {
      try {
        const lineas = await fetchLineasPedido(id);
        if (!cancelled) setLineasPedido(lineas);
      } catch (e) {
        if (!cancelled) {
          setLineasPedido([]);
          void avisar(e?.message || 'No se pudieron cargar los productos del pedido');
        }
      } finally {
        if (!cancelled) setLoadingLineas(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pedidoEdicion?.id_pedido]);

  useEffect(() => {
    setCatalogoPaso('categorias');
    setCategoriaMenuSeleccionada(null);
    setFiltroNombreProducto('');
  }, [pedidoEdicion?.id_pedido]);

  useEffect(() => {
    const cargandoParaFinalizar = modalConfirmacionAccion === 'finalizar' && !esRepartidor;
    if (!modalNuevoPedido && !modalEdicionAbierto && !cargandoParaFinalizar) return undefined;
    let cancelled = false;
    setLoadingRepartidores(true);
    (async () => {
      try {
        const lista = await fetchRepartidoresEnvio();
        if (!cancelled) setRepartidoresOpciones(lista);
      } catch {
        if (!cancelled) setRepartidoresOpciones([]);
      } finally {
        if (!cancelled) setLoadingRepartidores(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [modalNuevoPedido, modalEdicionAbierto, modalConfirmacionAccion, esRepartidor]);

  const sincronizarFormEnvioDesdePedido = useCallback((p) => {
    if (!p?.id_pedido) return;
    const idRep = Number(p.id_colaborador_repartidor);
    const costo = Number(p.costo_envio ?? 0);
    const isEnvio = idRep > 0 || costo > 0;
    setFormEnvioEdicion({
      tipo_entrega: isEnvio ? 'envio' : 'pickup',
      id_colaborador_repartidor: idRep > 0 ? String(idRep) : '',
      costo_envio: isEnvio ? String(costo) : '',
      notas: String(p.notas ?? ''),
    });
  }, []);

  const sincronizarPagoDesdePedido = useCallback((p) => {
    if (!p?.id_pedido) return;
    if (Number(p.pago_dividido) === 1 && Array.isArray(p.pagos) && p.pagos.length > 0) {
      setModoPagoEdicion('dividido');
      const montos = { 1: '', 2: '', 3: '' };
      p.pagos.forEach((pp) => {
        const id = Number(pp.id_metodo_pago);
        if (montos[id] !== undefined) {
          montos[id] = String(Number(pp.monto || 0));
        }
      });
      setMontosPagoEdicion(montos);
    } else {
      setModoPagoEdicion('unico');
      setIdMetodoPagoEdicion(Number(p.id_metodo_pago) > 0 ? Number(p.id_metodo_pago) : 1);
      setMontosPagoEdicion({ 1: '', 2: '', 3: '' });
    }
  }, []);

  const categoriasConProductos = useMemo(() => {
    const idsConProducto = new Set(productos.map((p) => String(p.id_categoria)));
    return categorias
      .filter((c) => idsConProducto.has(String(c.id_categoria)))
      .sort((a, b) => String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es'));
  }, [categorias, productos]);

  const productosDeCategoriaMenu = useMemo(() => {
    if (!categoriaMenuSeleccionada) return [];
    const idCat = String(categoriaMenuSeleccionada.id_categoria);
    return productos.filter((p) => String(p.id_categoria) === idCat);
  }, [productos, categoriaMenuSeleccionada]);

  const filtroNombreProductoNorm = useMemo(
    () => normalizarBusqueda(filtroNombreProducto),
    [filtroNombreProducto]
  );

  const pedidosPorRol = useMemo(() => {
    if (!esRepartidor) return pedidos;
    return filtrarPedidosPorRepartidor(pedidos, usuario?.id_colaborador);
  }, [pedidos, esRepartidor, usuario?.id_colaborador]);

  const pedidosFiltrados = useMemo(
    () => filtrarPedidosPorId(pedidosPorRol, filtroIdPedido),
    [pedidosPorRol, filtroIdPedido]
  );

  const categoriasConProductosFiltradas = useMemo(() => {
    if (!filtroNombreProductoNorm) return categoriasConProductos;
    return categoriasConProductos.filter((cat) =>
      productos.some(
        (p) =>
          String(p.id_categoria) === String(cat.id_categoria) &&
          productoCoincideNombre(p, filtroNombreProductoNorm)
      )
    );
  }, [categoriasConProductos, productos, filtroNombreProductoNorm]);

  const productosDeCategoriaMenuFiltrados = useMemo(
    () =>
      productosDeCategoriaMenu.filter((p) =>
        productoCoincideNombre(p, filtroNombreProductoNorm)
      ),
    [productosDeCategoriaMenu, filtroNombreProductoNorm]
  );

  const enModoBusquedaProducto = filtroNombreProductoNorm.length > 0;

  const productosBusquedaGlobal = useMemo(() => {
    if (!filtroNombreProductoNorm) return [];
    return productos
      .filter((p) => productoCoincideNombre(p, filtroNombreProductoNorm))
      .sort((a, b) => String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es'));
  }, [productos, filtroNombreProductoNorm]);

  const sumaMontosPagoEdicion = useMemo(() => {
    return METODOS_PAGO_OPCIONES.reduce((acc, { id }) => {
      const raw = String(montosPagoEdicion[id] ?? '').trim().replace(',', '.');
      const n = raw === '' ? 0 : parseFloat(raw);
      return acc + (Number.isNaN(n) || n < 0 ? 0 : n);
    }, 0);
  }, [montosPagoEdicion]);

  useEffect(() => {
    const teniaBusqueda = prevFiltroProductoRef.current.length > 0;
    prevFiltroProductoRef.current = filtroNombreProductoNorm;
    if (teniaBusqueda && !filtroNombreProductoNorm) {
      setCatalogoPaso('categorias');
      setCategoriaMenuSeleccionada(null);
    }
  }, [filtroNombreProductoNorm]);

  const resetFormNuevoPedido = () =>
    setFormPedido({
      nombre_cliente: '',
      notas: '',
      id_metodo_pago: 1,
      tipo_entrega: 'pickup',
      id_colaborador_repartidor: '',
      costo_envio: '',
    });

  const handleSubmitPedido = async (e) => {
    e.preventDefault();
    if (!formPedido.nombre_cliente.trim()) {
      void avisar('El nombre del cliente es obligatorio');
      return;
    }
    const payload = {
      nombre_cliente: formPedido.nombre_cliente.trim(),
      notas: String(formPedido.notas ?? '').trim(),
      nombre_mesero: nombreMesero,
      id_metodo_pago: Number(formPedido.id_metodo_pago) || 1,
    };
    if (formPedido.tipo_entrega === 'envio') {
      const idRep = Number(formPedido.id_colaborador_repartidor);
      if (!idRep) {
        void avisar('Selecciona un repartidor para el envío');
        return;
      }
      const raw = String(formPedido.costo_envio ?? '').trim().replace(',', '.');
      const costo = raw === '' ? 0 : parseFloat(raw);
      if (Number.isNaN(costo) || costo < 0) {
        void avisar('Indica un precio de envío válido (0 o mayor)');
        return;
      }
      payload.id_colaborador_repartidor = idRep;
      payload.costo_envio = costo;
    } else {
      const idRepOpt = Number(formPedido.id_colaborador_repartidor);
      if (idRepOpt) {
        const rawP = String(formPedido.costo_envio ?? '').trim().replace(',', '.');
        const costoP = rawP === '' ? 0 : parseFloat(rawP);
        if (Number.isNaN(costoP) || costoP < 0) {
          void avisar('Indica un precio de envío válido (0 o mayor) o deja el repartidor sin seleccionar');
          return;
        }
        payload.id_colaborador_repartidor = idRepOpt;
        payload.costo_envio = costoP;
      } else {
        payload.costo_envio = 0;
      }
    }
    try {
      await createPedido(payload);
      setModalNuevoPedido(false);
      resetFormNuevoPedido();
      await loadPedidos();
    } catch (err) {
      void avisar(err?.message || 'No se pudo crear el pedido');
    }
  };

  const textoConfirmacionEsperado = useMemo(
    () => textoConfirmacionRequerido(modalConfirmacionAccion, esRepartidor),
    [modalConfirmacionAccion, esRepartidor]
  );

  const confirmacionAccionValida =
    modalConfirmacionAccion === 'finalizar' ||
    (modalConfirmacionAccion != null &&
      confirmacionAccionTexto.trim().toUpperCase() === textoConfirmacionEsperado);

  const abrirModalConfirmacion = useCallback((accion) => {
    setConfirmacionAccionTexto('');
    if (accion === 'finalizar') setFinalizarConNota(false);
    setModalConfirmacionAccion(accion);
  }, []);

  const cerrarModalConfirmacion = useCallback(() => {
    setModalConfirmacionAccion(null);
    setConfirmacionAccionTexto('');
  }, []);

  const handleFinalizarDesdeModal = () => {
    const p = pedidoResumenModal;
    if (!p?.id_pedido) return;
    const idRep = Number(p.id_colaborador_repartidor);
    setFinalizarRepartidorId(idRep > 0 ? String(idRep) : '');
    setFinalizarMetodoPagoId(String(Number(p.id_metodo_pago) > 0 ? Number(p.id_metodo_pago) : 1));
    abrirModalConfirmacion('finalizar');
  };

  const aplicarAjustesPreviosFinalizar = async (p) => {
    const idPedido = p.id_pedido;
    const idRepActual =
      Number(p.id_colaborador_repartidor) > 0 ? String(Number(p.id_colaborador_repartidor)) : '';
    const idPagoActual = String(Number(p.id_metodo_pago) > 0 ? Number(p.id_metodo_pago) : 1);

    if (finalizarRepartidorId !== idRepActual) {
      const idRep = Number(finalizarRepartidorId);
      await updatePedidoEnvio({
        id_pedido: idPedido,
        id_colaborador_repartidor: idRep > 0 ? idRep : null,
        costo_envio: idRep > 0 ? Number(p.costo_envio ?? 0) : 0,
        notas: String(p.notas ?? '').trim(),
      });
    }

    if (finalizarMetodoPagoId !== idPagoActual) {
      await updatePedidoMetodoPago({
        id_pedido: idPedido,
        id_metodo_pago: Number(finalizarMetodoPagoId) || 1,
      });
    }
  };

  const ejecutarEliminarPedido = async (idPedido) => {
    setModalPedidoBusy(true);
    try {
      await eliminarPedido(idPedido);
      cerrarModalResumen();
      await loadPedidos();
    } catch (e) {
      void avisar(e?.message || 'No se pudo eliminar el pedido');
    } finally {
      setModalPedidoBusy(false);
    }
  };

  const handleConfirmarAccionPedido = async (e) => {
    e.preventDefault();
    const p = pedidoResumenModal;
    if (!p?.id_pedido || !confirmacionAccionValida || !modalConfirmacionAccion) return;
    const idPedido = p.id_pedido;
    const accion = modalConfirmacionAccion;
    if (accion === 'eliminar') {
      cerrarModalConfirmacion();
      await ejecutarEliminarPedido(idPedido);
      return;
    }

    setModalPedidoBusy(true);
    try {
      if (!esRepartidor) {
        await aplicarAjustesPreviosFinalizar(p);
      }
      await finalizarPedido(idPedido, { tiene_nota: finalizarConNota });
      cerrarModalConfirmacion();
      cerrarModalResumen();
      await loadPedidos();
    } catch (err) {
      void avisar(err?.message || 'No se pudo finalizar el pedido');
    } finally {
      setModalPedidoBusy(false);
    }
  };

  const handleEliminarDesdeModal = () => {
    const p = pedidoResumenModal;
    if (!p?.id_pedido) return;
    abrirModalConfirmacion('eliminar');
  };

  const handleEditarDesdeModal = () => {
    if (esRepartidor) return;
    const p = pedidoResumenModal;
    if (!p) return;
    sincronizarFormEnvioDesdePedido(p);
    sincronizarPagoDesdePedido(p);
    setPedidoEdicion(p);
    setModalEdicionAbierto(true);
  };

  const pagoEdicionSinCambios = useMemo(() => {
    if (!pedidoEdicion) return true;
    if (modoPagoEdicion === 'unico') {
      return (
        Number(pedidoEdicion.pago_dividido) !== 1 &&
        Number(idMetodoPagoEdicion) === Number(pedidoEdicion.id_metodo_pago ?? 1)
      );
    }
    if (Number(pedidoEdicion.pago_dividido) !== 1) return false;
    const actuales = { 1: 0, 2: 0, 3: 0 };
    (pedidoEdicion.pagos || []).forEach((pp) => {
      const id = Number(pp.id_metodo_pago);
      if (actuales[id] !== undefined) actuales[id] = Number(pp.monto || 0);
    });
    return METODOS_PAGO_OPCIONES.every(({ id }) => {
      const raw = String(montosPagoEdicion[id] ?? '').trim().replace(',', '.');
      const n = raw === '' ? 0 : parseFloat(raw);
      const val = Number.isNaN(n) ? 0 : n;
      return Math.abs(val - actuales[id]) < 0.01;
    });
  }, [pedidoEdicion, modoPagoEdicion, idMetodoPagoEdicion, montosPagoEdicion]);

  const handleGuardarPagoEdicion = async () => {
    if (!pedidoEdicion?.id_pedido) return;
    const idPedido = pedidoEdicion.id_pedido;
    const total = Number(pedidoEdicion.total || 0);

    if (modoPagoEdicion === 'dividido') {
      const pagos = METODOS_PAGO_OPCIONES.map(({ id }) => {
        const raw = String(montosPagoEdicion[id] ?? '').trim().replace(',', '.');
        const monto = raw === '' ? 0 : parseFloat(raw);
        return { id_metodo_pago: id, monto: Number.isNaN(monto) ? 0 : monto };
      }).filter((p) => p.monto > 0);

      if (pagos.length === 0) {
        void avisar('Indica al menos un monto mayor a cero');
        return;
      }
      if (Math.abs(sumaMontosPagoEdicion - total) > 0.01) {
        void avisar(
          `La suma de los pagos ($${sumaMontosPagoEdicion.toFixed(2)}) debe coincidir con el total del pedido ($${total.toFixed(2)})`
        );
        return;
      }

      setGuardandoMetodoPagoEdicion(true);
      try {
        await updatePedidoPagosDivididos({ id_pedido: idPedido, pagos });
        const { actualizado } = await refrescarPedidoYLineas(idPedido);
        if (actualizado) sincronizarPagoDesdePedido(actualizado);
      } catch (e) {
        void avisar(e?.message || 'No se pudieron guardar los pagos divididos');
      } finally {
        setGuardandoMetodoPagoEdicion(false);
      }
      return;
    }

    const idMp = Number(idMetodoPagoEdicion) > 0 ? Number(idMetodoPagoEdicion) : 1;
    if (pagoEdicionSinCambios) return;

    setGuardandoMetodoPagoEdicion(true);
    try {
      await updatePedidoMetodoPago({ id_pedido: idPedido, id_metodo_pago: idMp });
      const { actualizado } = await refrescarPedidoYLineas(idPedido);
      if (actualizado) sincronizarPagoDesdePedido(actualizado);
    } catch (e) {
      void avisar(e?.message || 'No se pudo actualizar el método de pago');
    } finally {
      setGuardandoMetodoPagoEdicion(false);
    }
  };

  const handleGuardarEnvioEdicion = async () => {
    if (!pedidoEdicion?.id_pedido) return;
    const idPedido = pedidoEdicion.id_pedido;
    if (formEnvioEdicion.tipo_entrega === 'envio') {
      const idRep = Number(formEnvioEdicion.id_colaborador_repartidor);
      if (!idRep) {
        void avisar('Selecciona un repartidor para el envío');
        return;
      }
      const raw = String(formEnvioEdicion.costo_envio ?? '').trim().replace(',', '.');
      const costo = raw === '' ? 0 : parseFloat(raw);
      if (Number.isNaN(costo) || costo < 0) {
        void avisar('Indica un precio de envío válido (0 o mayor)');
        return;
      }
      setGuardandoEnvioEdicion(true);
      try {
        await updatePedidoEnvio({
          id_pedido: idPedido,
          id_colaborador_repartidor: idRep,
          costo_envio: costo,
          notas: String(formEnvioEdicion.notas ?? '').trim(),
        });
        const { actualizado } = await refrescarPedidoYLineas(idPedido);
        if (actualizado) sincronizarFormEnvioDesdePedido(actualizado);
      } catch (e) {
        void avisar(e?.message || 'No se pudo guardar el envío');
      } finally {
        setGuardandoEnvioEdicion(false);
      }
      return;
    }
    setGuardandoEnvioEdicion(true);
    try {
      await updatePedidoEnvio({
        id_pedido: idPedido,
        id_colaborador_repartidor: null,
        costo_envio: 0,
        notas: String(formEnvioEdicion.notas ?? '').trim(),
      });
      const { actualizado } = await refrescarPedidoYLineas(idPedido);
      if (actualizado) sincronizarFormEnvioDesdePedido(actualizado);
    } catch (e) {
      void avisar(e?.message || 'No se pudo guardar el envío');
    } finally {
      setGuardandoEnvioEdicion(false);
    }
  };

  const getCantidadCatalogo = (idProducto) => {
    const v = cantidadCatalogo[idProducto];
    if (v === undefined || v === '') return 1;
    const n = parseInt(String(v), 10);
    return Number.isNaN(n) || n < 1 ? 1 : n;
  };

  const handleAgregarProducto = useCallback(
    async (prod) => {
      if (!pedidoEdicion) return;

      const cantidad = getCantidadCatalogo(prod.id_producto);
      const idPedido = pedidoEdicion.id_pedido;
      const busyKey = `add-${prod.id_producto}`;
      setLineaBusyKey(busyKey);
      try {
        await addProductoAPedido({
          id_pedido: idPedido,
          id_producto: prod.id_producto,
          cantidad,
        });
        const { actualizado, lineas } = await refrescarPedidoYLineas(idPedido);
        if (getAutoImprimirAlAgregar()) {
          if (getImprimirPorRedTermica()) {
            await enviarComandaImpresoraRed(idPedido);
          } else if (actualizado) {
            await imprimirComandaPedido({
              pedido: actualizado,
              lineas,
              nombreMesero,
            });
          }
        }
      } catch (e) {
        void avisar(e?.message || 'No se pudo agregar el producto al pedido');
      } finally {
        setLineaBusyKey('');
      }
    },
    [pedidoEdicion, refrescarPedidoYLineas, cantidadCatalogo, nombreMesero]
  );

  const handleDeltaCantidad = useCallback(
    async (linea, delta) => {
      const idPedido = linea.id_pedido;
      const idProducto = linea.id_producto;
      const actual = Number(linea.cantidad) || 0;
      const siguiente = actual + delta;
      const key = `${idProducto}-${delta < 0 ? 'dec' : 'inc'}`;
      setLineaBusyKey(key);
      try {
        if (siguiente < 1) {
          const quitar = await confirmar('¿Quitar este producto del pedido?', {
            titulo: 'Quitar producto',
            confirmarTexto: 'Quitar',
            tono: 'peligro',
          });
          if (!quitar) return;
          await removeProductoDePedido(idPedido, idProducto);
        } else {
          await updateCantidadLineaPedido({
            id_pedido: idPedido,
            id_producto: idProducto,
            cantidad: siguiente,
          });
        }
        await refrescarPedidoYLineas(idPedido);
      } catch (e) {
        void avisar(e?.message || 'No se pudo actualizar la cantidad');
      } finally {
        setLineaBusyKey('');
      }
    },
    [confirmar, refrescarPedidoYLineas]
  );

  const handleCantidadInputBlur = useCallback(
    async (linea, raw) => {
      const n = parseInt(String(raw).trim(), 10);
      const idPedido = linea.id_pedido;
      const idProducto = linea.id_producto;
      const actual = Number(linea.cantidad) || 0;
      if (Number.isNaN(n) || n < 1) {
        await refrescarPedidoYLineas(idPedido);
        return;
      }
      if (n === actual) return;
      setLineaBusyKey(`qty-${idProducto}`);
      try {
        await updateCantidadLineaPedido({
          id_pedido: idPedido,
          id_producto: idProducto,
          cantidad: n,
        });
        await refrescarPedidoYLineas(idPedido);
      } catch (e) {
        void avisar(e?.message || 'No se pudo actualizar la cantidad');
        await refrescarPedidoYLineas(idPedido);
      } finally {
        setLineaBusyKey('');
      }
    },
    [refrescarPedidoYLineas]
  );

  const handleEliminarLinea = useCallback(
    async (linea) => {
      const quitar = await confirmar(`¿Quitar ${linea.nombre_producto || 'este producto'} del pedido?`, {
        titulo: 'Quitar producto',
        confirmarTexto: 'Quitar',
        tono: 'peligro',
      });
      if (!quitar) return;
      const idPedido = linea.id_pedido;
      setLineaBusyKey(`del-${linea.id_producto}`);
      try {
        await removeProductoDePedido(idPedido, linea.id_producto);
        await refrescarPedidoYLineas(idPedido);
      } catch (e) {
        void avisar(e?.message || 'No se pudo eliminar el producto');
      } finally {
        setLineaBusyKey('');
      }
    },
    [confirmar, refrescarPedidoYLineas]
  );

  const lineaColumns = useMemo(
    () => [
      { key: 'nombre_producto', label: 'Producto' },
      {
        key: 'precio_unitario',
        label: 'P. unitario',
        render: (v) => `$${Number(v || 0).toFixed(2)}`,
      },
      {
        key: 'cantidad',
        label: 'Cantidad',
        render: (v, row) => {
          return (
            <div className={pedidoStyles.qtyControl}>
              <button
                type="button"
                className={pedidoStyles.qtyBtn}
                aria-label="Reducir cantidad"
                disabled={!!lineaBusyKey}
                onClick={() => handleDeltaCantidad(row, -1)}
              >
                <MinusIcon aria-hidden />
              </button>
              <input
                key={`${row.id_producto}-${row.cantidad}`}
                type="number"
                min={1}
                className={pedidoStyles.qtyInput}
                defaultValue={v}
                disabled={!!lineaBusyKey}
                aria-label={`Cantidad de ${row.nombre_producto}`}
                onBlur={(e) => handleCantidadInputBlur(row, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.target.blur();
                }}
              />
              <button
                type="button"
                className={pedidoStyles.qtyBtn}
                aria-label="Aumentar cantidad"
                disabled={!!lineaBusyKey}
                onClick={() => handleDeltaCantidad(row, 1)}
              >
                <PlusIcon aria-hidden />
              </button>
            </div>
          );
        },
      },
      {
        key: 'subtotal',
        label: 'Subtotal',
        render: (v) => `$${Number(v || 0).toFixed(2)}`,
      },
      {
        key: 'acciones',
        label: '',
        render: (_, row) => (
          <button
            type="button"
            className={pedidoStyles.dangerButton}
            disabled={!!lineaBusyKey}
            onClick={() => handleEliminarLinea(row)}
          >
            <TrashIcon aria-hidden />
            Quitar
          </button>
        ),
      },
    ],
    [handleDeltaCantidad, handleCantidadInputBlur, handleEliminarLinea, lineaBusyKey]
  );

  const tarjetaProductoCatalogo = (prod) => (
    <article
      key={prod.id_producto}
      className={pedidoStyles.productMenuCard}
      role="listitem"
    >
      <h5 className={pedidoStyles.productMenuCardTitle}>{prod.nombre}</h5>
      <p className={pedidoStyles.productMenuCardPrice}>
        ${Number(prod.precio || 0).toFixed(2)}
      </p>
      {prod.descripcion?.trim() ? (
        <p className={pedidoStyles.productMenuCardDesc}>{prod.descripcion}</p>
      ) : null}
      <div className={pedidoStyles.productMenuCardActions}>
        <input
          type="number"
          min={1}
          className={pedidoStyles.catalogQtyInput}
          value={cantidadCatalogo[prod.id_producto] ?? ''}
          placeholder="1"
          aria-label={`Cantidad para ${prod.nombre}`}
          onChange={(e) =>
            setCantidadCatalogo((prev) => ({
              ...prev,
              [prod.id_producto]: e.target.value,
            }))
          }
        />
        <button
          type="button"
          className={pedidoStyles.actionButton}
          disabled={lineaBusyKey === `add-${prod.id_producto}`}
          onClick={() => handleAgregarProducto(prod)}
        >
          Agregar
        </button>
      </div>
    </article>
  );

  return (
    <div
      className={styles.dashboard}
      data-repartidor-mode={esRepartidor ? 'true' : undefined}
    >
      {avisoModal}
      {esRepartidor ? (
        <div className={pedidoStyles.repartidorModeBanner} role="status" aria-live="polite">
          <span className={pedidoStyles.repartidorModeIcon} aria-hidden>
            <TruckIcon />
          </span>
          <div className={pedidoStyles.repartidorModeText}>
            <span className={pedidoStyles.repartidorModeBadge}>Modo repartidor</span>
            <p className={pedidoStyles.repartidorModeHint}>
              Vista restringida: solo puedes consultar tus entregas asignadas y marcarlas como
              terminadas. No puedes agregar, editar ni imprimir pedidos.
            </p>
          </div>
        </div>
      ) : null}

      <h1 className={styles.greeting}>{esRepartidor ? 'Mis entregas' : 'Mis pedidos'}</h1>

      <section className={styles.contentSection} aria-label="Pedidos activos y creación de pedidos">
        <div className={pedidoStyles.pageHeader}>
          <div className={pedidoStyles.pageHeaderRow}>
            <h2 className={pedidoStyles.sectionTitle}>
              {esRepartidor ? 'Entregas asignadas' : 'Pedidos activos'}
            </h2>
            {!esRepartidor ? (
              <button
                type="button"
                className={pedidoStyles.primaryButton}
                onClick={() => setModalNuevoPedido(true)}
              >
                <PlusIcon aria-hidden />
                Nuevo pedido
              </button>
            ) : null}
          </div>
          {!esRepartidor ? (
            <>
              <label className={pedidoStyles.printToggle}>
                <input
                  type="checkbox"
                  checked={autoImprimirAlAgregar}
                  onChange={onToggleAutoImprimirAlAgregar}
                />
                <span>
                  Imprimir comanda al agregar un producto (abre el cuadro de impresión del sistema para
                  cocina o PDF)
                </span>
              </label>
              <label className={pedidoStyles.printToggle}>
                <input
                  type="checkbox"
                  checked={imprimirRedTermica}
                  onChange={onToggleImprimirRedTermica}
                />
                <span>
                  Usar impresora térmica por red (IP): el servidor envía ESC/POS al equipo configurado en{' '}
                  <code className={pedidoStyles.envCode}>THERMAL_PRINTER_HOST</code> del archivo .env
                </span>
              </label>
            </>
          ) : null}
          <div className={pedidoStyles.filterBar}>
            <label className={pedidoStyles.formLabel} htmlFor="filtro-id-pedido">
              Buscar por número de pedido
            </label>
            <input
              id="filtro-id-pedido"
              type="search"
              inputMode="numeric"
              className={pedidoStyles.formInput}
              placeholder="Ej. 42"
              value={filtroIdPedido}
              onChange={(e) => setFiltroIdPedido(e.target.value)}
              aria-label="Filtrar pedidos activos por ID"
            />
          </div>
        </div>

        {errorPedidos && <div className={pedidoStyles.errorBanner}>{errorPedidos}</div>}

        <div
          className={pedidoStyles.cardsGrid}
          role="list"
          aria-label="Lista de pedidos por cliente"
          data-antiguedad-tick={antiguedadTick}
        >
          {loadingPedidos ? (
            <p className={pedidoStyles.cardsEmpty}>Cargando pedidos…</p>
          ) : pedidosPorRol.length === 0 ? (
            <p className={pedidoStyles.cardsEmpty}>
              {esRepartidor
                ? 'No tienes entregas asignadas en este momento.'
                : 'No hay pedidos activos. Crea uno nuevo para comenzar.'}
            </p>
          ) : pedidosFiltrados.length === 0 ? (
            <p className={pedidoStyles.cardsEmpty}>
              Ningún pedido coincide con «{filtroIdPedido.trim()}».
            </p>
          ) : (
            pedidosFiltrados.map((p) => {
              const timingClass = claseCardPorAntiguedadPedido(p, pedidoStyles);
              return (
                <button
                  key={p.id_pedido}
                  type="button"
                  role="listitem"
                  className={[pedidoStyles.clientCard, timingClass].filter(Boolean).join(' ')}
                  aria-label={`Pedido ${p.nombre_cliente || 'Cliente'}. ${lineaEntregaPedido(p).texto}. ${etiquetaAntiguedadPedido(p)}`}
                  onClick={() => {
                    setPedidoResumenModal(p);
                    setModalEdicionAbierto(false);
                    setPedidoEdicion(null);
                  }}
                >
                  <span className={pedidoStyles.clientCardName}>{p.nombre_cliente || 'Cliente'}</span>
                  {etiquetaComandaDelDia(p) ? (
                    <span className={pedidoStyles.clientCardComandaDia}>{etiquetaComandaDelDia(p)}</span>
                  ) : null}
                  <span className={pedidoStyles.clientCardEntrega}>{lineaEntregaPedido(p).texto}</span>
                </button>
              );
            })
          )}
        </div>
      </section>

      {pedidoResumenModal && (
        <>
        <div
          className={pedidoStyles.modalOverlay}
          role="presentation"
          onClick={cerrarModalResumen}
        >
          <div
            className={`${pedidoStyles.modalBox} ${pedidoStyles.modalBoxWide}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-pedido-resumen-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="modal-pedido-resumen-title" className={pedidoStyles.modalClienteNombre}>
              {pedidoResumenModal.nombre_cliente || 'Cliente'}
            </h2>
            <ul className={pedidoStyles.modalDetailList}>
              <li className={pedidoStyles.modalDetailRow}>
                <span className={pedidoStyles.modalDetailLabel}>Registro del pedido</span>
                <span className={pedidoStyles.modalDetailValue}>
                  {formatearEntrada(instantePedidoParaAntiguedad(pedidoResumenModal))}
                </span>
              </li>
              {Number(pedidoResumenModal.numero_comanda_dia) > 0 ? (
                <li className={pedidoStyles.modalDetailRow}>
                  <span className={pedidoStyles.modalDetailLabel}>Comanda del día</span>
                  <span className={pedidoStyles.modalDetailValue}>
                    #{Number(pedidoResumenModal.numero_comanda_dia)}
                  </span>
                </li>
              ) : null}
              <li className={pedidoStyles.modalDetailRow}>
                <span className={pedidoStyles.modalDetailLabel}>Total</span>
                <span className={pedidoStyles.modalDetailValue}>
                  ${Number(pedidoResumenModal.total || 0).toFixed(2)}
                </span>
              </li>
              <li className={pedidoStyles.modalDetailRow}>
                <span className={pedidoStyles.modalDetailLabel}>Pago</span>
                <span className={pedidoStyles.modalDetailValue}>
                  {etiquetaPagoPedido(pedidoResumenModal)}
                </span>
              </li>
              <li className={pedidoStyles.modalDetailRow}>
                <span className={pedidoStyles.modalDetailLabel}>Entrega</span>
                <span className={pedidoStyles.modalDetailValue}>
                  {lineaEntregaPedido(pedidoResumenModal).texto}
                </span>
              </li>
              <li className={pedidoStyles.modalDetailRow}>
                <span className={pedidoStyles.modalDetailLabel}>Notas</span>
                <span className={pedidoStyles.modalDetailNotes}>
                  {String(pedidoResumenModal.notas ?? '').trim() || 'Sin notas registradas'}
                </span>
              </li>
            </ul>

            {esRepartidor ? (
              <div className={pedidoStyles.lineasSection} style={{ marginTop: 12 }}>
                <h3 className={pedidoStyles.subsectionTitle}>Productos del pedido</h3>
                {loadingLineasResumen ? (
                  <p className={pedidoStyles.catalogEmpty}>Cargando productos…</p>
                ) : lineasResumenModal.length === 0 ? (
                  <p className={pedidoStyles.catalogEmpty}>Sin productos registrados</p>
                ) : (
                  <ul className={pedidoStyles.modalDetailList}>
                    {lineasResumenModal.map((linea) => (
                      <li
                        key={`${linea.id_producto}-${linea.cantidad}`}
                        className={pedidoStyles.modalDetailRow}
                      >
                        <span className={pedidoStyles.modalDetailLabel}>
                          {linea.nombre_producto} × {linea.cantidad}
                        </span>
                        <span className={pedidoStyles.modalDetailValue}>
                          ${Number(linea.subtotal || 0).toFixed(2)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}

            <div className={pedidoStyles.modalActions}>
              {!esRepartidor ? (
                <>
                  <button
                    type="button"
                    className={`${pedidoStyles.modalActionBtn} ${pedidoStyles.modalActionPrint}`}
                    disabled={modalPedidoBusy}
                    onClick={() => handleImprimirComanda(pedidoResumenModal)}
                  >
                    <span className={pedidoStyles.modalActionPrintInner}>
                      <PrinterIcon aria-hidden />
                      Imprimir comanda
                    </span>
                  </button>
                  <button
                    type="button"
                    className={`${pedidoStyles.modalActionBtn} ${pedidoStyles.modalActionEdit}`}
                    disabled={modalPedidoBusy}
                    onClick={handleEditarDesdeModal}
                  >
                    Editar
                  </button>
                </>
              ) : null}
              <button
                type="button"
                className={`${pedidoStyles.modalActionBtn} ${pedidoStyles.modalActionFinalize}`}
                disabled={modalPedidoBusy}
                onClick={handleFinalizarDesdeModal}
              >
                {esRepartidor ? 'Terminar entrega' : 'Finalizar'}
              </button>
              {!esRepartidor ? (
                <button
                  type="button"
                  className={`${pedidoStyles.modalActionBtn} ${pedidoStyles.modalActionDelete}`}
                  disabled={modalPedidoBusy}
                  onClick={handleEliminarDesdeModal}
                >
                  Eliminar
                </button>
              ) : null}
            </div>

            <button type="button" className={pedidoStyles.modalCloseLink} onClick={cerrarModalResumen}>
              Cerrar
            </button>
          </div>
        </div>

        {modalConfirmacionAccion && pedidoResumenModal && (
          <div
            className={pedidoStyles.modalOverlayConfirmFinalizar}
            role="presentation"
            onClick={cerrarModalConfirmacion}
          >
            <div
              className={pedidoStyles.modalBox}
              role="dialog"
              aria-modal="true"
              aria-labelledby="modal-confirmar-accion-title"
              onClick={(e) => e.stopPropagation()}
            >
              <h2 id="modal-confirmar-accion-title" className={pedidoStyles.modalTitle}>
                {tituloModalConfirmacion(modalConfirmacionAccion, esRepartidor)}
              </h2>
              <p className={pedidoStyles.confirmFinalizarHint}>
                {modalConfirmacionAccion === 'finalizar' ? (
                  esRepartidor ? (
                    <>
                      Confirma para terminar la entrega de{' '}
                      <strong>{pedidoResumenModal.nombre_cliente || 'Cliente'}</strong>.
                    </>
                  ) : (
                    <>
                      Revisa el repartidor y el tipo de pago de{' '}
                      <strong>{pedidoResumenModal.nombre_cliente || 'Cliente'}</strong>. Puedes
                      cambiarlos antes de cerrar el pedido.
                    </>
                  )
                ) : (
                  (() => {
                    const msg = mensajeModalConfirmacion(
                      modalConfirmacionAccion,
                      esRepartidor,
                      pedidoResumenModal.nombre_cliente
                    );
                    return (
                      <>
                        Para {msg.verbo} <strong>{msg.cliente}</strong>, escribe{' '}
                        <strong>{msg.textoRequerido}</strong> en el campo siguiente.
                        {msg.descripcion ? ` ${msg.descripcion}` : null}
                      </>
                    );
                  })()
                )}
              </p>
              <form onSubmit={handleConfirmarAccionPedido}>
                {modalConfirmacionAccion === 'finalizar' && !esRepartidor ? (
                  <>
                    <div className={pedidoStyles.formGroup}>
                      <label className={pedidoStyles.formLabel} htmlFor="finalizar-repartidor">
                        Repartidor
                      </label>
                      <select
                        id="finalizar-repartidor"
                        className={pedidoStyles.formSelect}
                        value={finalizarRepartidorId}
                        onChange={(e) => setFinalizarRepartidorId(e.target.value)}
                        disabled={modalPedidoBusy || loadingRepartidores}
                      >
                        <option value="">
                          {loadingRepartidores ? 'Cargando…' : 'Sin repartidor (recogida)'}
                        </option>
                        {repartidoresOpciones.map((r) => (
                          <option key={r.id_colaborador} value={String(r.id_colaborador)}>
                            {`${r.nombre || ''} ${r.apellido || ''}`.trim() ||
                              `ID ${r.id_colaborador}`}
                          </option>
                        ))}
                        {finalizarRepartidorId &&
                        !repartidoresOpciones.some(
                          (r) => String(r.id_colaborador) === String(finalizarRepartidorId)
                        ) ? (
                          <option value={finalizarRepartidorId}>
                            {nombreRepartidorLabel(pedidoResumenModal)}
                          </option>
                        ) : null}
                      </select>
                    </div>
                    <div className={pedidoStyles.formGroup}>
                      <label className={pedidoStyles.formLabel} htmlFor="finalizar-pago">
                        Tipo de pago
                      </label>
                      <select
                        id="finalizar-pago"
                        className={pedidoStyles.formSelect}
                        value={finalizarMetodoPagoId}
                        onChange={(e) => setFinalizarMetodoPagoId(e.target.value)}
                        disabled={modalPedidoBusy}
                      >
                        {METODOS_PAGO_OPCIONES.map((m) => (
                          <option key={m.id} value={String(m.id)}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                      {Number(pedidoResumenModal.pago_dividido) === 1 ? (
                        <p className={pedidoStyles.confirmFinalizarHint}>
                          Este pedido tiene pago dividido ({etiquetaPagoPedido(pedidoResumenModal)}).
                          Si cambias el método, el total queda en ese único tipo de pago.
                        </p>
                      ) : null}
                    </div>
                  </>
                ) : modalConfirmacionAccion === 'eliminar' ? (
                  <div className={pedidoStyles.formGroup}>
                    <label className={pedidoStyles.formLabel} htmlFor="confirmacion-accion-texto">
                      Confirmación
                    </label>
                    <input
                      id="confirmacion-accion-texto"
                      type="text"
                      className={pedidoStyles.formInput}
                      value={confirmacionAccionTexto}
                      onChange={(e) => setConfirmacionAccionTexto(e.target.value)}
                      placeholder={textoConfirmacionEsperado}
                      autoComplete="off"
                      autoFocus
                      disabled={modalPedidoBusy}
                    />
                  </div>
                ) : null}
                {modalConfirmacionAccion === 'finalizar' ? (
                  <div className={pedidoStyles.formGroup}>
                    <label className={pedidoStyles.radioLabel} htmlFor="finalizar-tiene-nota">
                      <input
                        id="finalizar-tiene-nota"
                        type="checkbox"
                        checked={finalizarConNota}
                        onChange={(e) => setFinalizarConNota(e.target.checked)}
                        disabled={modalPedidoBusy}
                      />
                      Este pedido tiene una nota
                    </label>
                    <p className={pedidoStyles.formHint}>
                      Queda marcado para el corte del día: ahí se puede revisar con más detalle y
                      corregir el pedido.
                    </p>
                  </div>
                ) : null}
                <div className={pedidoStyles.formActions}>
                  <button
                    type="button"
                    className={pedidoStyles.secondaryButton}
                    disabled={modalPedidoBusy}
                    onClick={cerrarModalConfirmacion}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className={
                      modalConfirmacionAccion === 'eliminar'
                        ? `${pedidoStyles.primaryButton} ${pedidoStyles.confirmDeleteButton}`
                        : pedidoStyles.primaryButton
                    }
                    disabled={modalPedidoBusy || !confirmacionAccionValida}
                  >
                    {etiquetaBotonConfirmacion(modalConfirmacionAccion, esRepartidor, modalPedidoBusy)}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {modalEdicionAbierto &&
          !esRepartidor &&
          pedidoEdicion &&
          pedidoEdicion.id_pedido === pedidoResumenModal.id_pedido && (
            <div
              className={pedidoStyles.modalOverlayNested}
              role="presentation"
              onClick={cerrarModalEdicion}
            >
              <div
                className={pedidoStyles.modalBoxEditor}
                role="dialog"
                aria-modal="true"
                aria-labelledby="modal-pedido-editor-title"
                onClick={(e) => e.stopPropagation()}
              >
                <div className={pedidoStyles.modalEditorBack}>
                  <button
                    type="button"
                    className={pedidoStyles.catalogBackBtn}
                    onClick={cerrarModalEdicion}
                  >
                    <ArrowLeftIcon aria-hidden />
                    Volver
                  </button>
                </div>
                <h2 id="modal-pedido-editor-title" className={pedidoStyles.modalEditorTitle}>
                  #{pedidoEdicion.id_pedido} · {pedidoEdicion.nombre_cliente}
                </h2>

                <div className={pedidoStyles.lineasSection} style={{ marginBottom: 8 }}>
                  <h3 className={pedidoStyles.subsectionTitle}>Entrega y repartidor</h3>
                  <fieldset className={pedidoStyles.formFieldset}>
                    <div className={pedidoStyles.radioRow}>
                      <label className={pedidoStyles.radioLabel}>
                        <input
                          type="radio"
                          name="tipo_entrega_edicion"
                          checked={formEnvioEdicion.tipo_entrega === 'pickup'}
                          onChange={() =>
                            setFormEnvioEdicion((prev) => ({
                              ...prev,
                              tipo_entrega: 'pickup',
                              id_colaborador_repartidor: '',
                              costo_envio: '',
                            }))
                          }
                          disabled={guardandoEnvioEdicion}
                        />
                        Pick up (mostrador)
                      </label>
                      <label className={pedidoStyles.radioLabel}>
                        <input
                          type="radio"
                          name="tipo_entrega_edicion"
                          checked={formEnvioEdicion.tipo_entrega === 'envio'}
                          onChange={() =>
                            setFormEnvioEdicion((prev) => ({ ...prev, tipo_entrega: 'envio' }))
                          }
                          disabled={guardandoEnvioEdicion}
                        />
                        Envío a domicilio
                      </label>
                    </div>
                  </fieldset>
                  {formEnvioEdicion.tipo_entrega === 'envio' ? (
                    <>
                      <div className={pedidoStyles.formGroup}>
                        <label className={pedidoStyles.formLabel} htmlFor="edicion-repartidor">
                          Repartidor *
                        </label>
                        <select
                          id="edicion-repartidor"
                          className={pedidoStyles.formSelect}
                          value={formEnvioEdicion.id_colaborador_repartidor}
                          onChange={(e) =>
                            setFormEnvioEdicion((prev) => ({
                              ...prev,
                              id_colaborador_repartidor: e.target.value,
                            }))
                          }
                          disabled={loadingRepartidores || guardandoEnvioEdicion}
                        >
                          <option value="">
                            {loadingRepartidores ? 'Cargando…' : '— Selecciona repartidor —'}
                          </option>
                          {repartidoresOpciones.map((r) => (
                            <option key={r.id_colaborador} value={r.id_colaborador}>
                              {`${r.nombre || ''} ${r.apellido || ''}`.trim() ||
                                `ID ${r.id_colaborador}`}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className={pedidoStyles.formGroup}>
                        <label className={pedidoStyles.formLabel} htmlFor="edicion-costo-envio">
                          Precio de envío *
                        </label>
                        <input
                          id="edicion-costo-envio"
                          type="number"
                          min={0}
                          step={0.01}
                          className={pedidoStyles.formInput}
                          value={formEnvioEdicion.costo_envio}
                          onChange={(e) =>
                            setFormEnvioEdicion((prev) => ({
                              ...prev,
                              costo_envio: e.target.value,
                            }))
                          }
                          disabled={guardandoEnvioEdicion}
                        />
                      </div>
                    </>
                  ) : null}
                  <div className={pedidoStyles.formActions} style={{ marginTop: 10 }}>
                    <button
                      type="button"
                      className={pedidoStyles.primaryButton}
                      disabled={guardandoEnvioEdicion || loadingRepartidores}
                      onClick={handleGuardarEnvioEdicion}
                    >
                      {guardandoEnvioEdicion ? 'Guardando…' : 'Guardar cambios'}
                    </button>
                  </div>
                </div>

                <div className={pedidoStyles.lineasSection} style={{ marginBottom: 8 }}>
                  <h3 className={pedidoStyles.subsectionTitle}>Método de pago</h3>
                  <fieldset className={pedidoStyles.formFieldset}>
                    <div className={pedidoStyles.radioRow}>
                      <label className={pedidoStyles.radioLabel}>
                        <input
                          type="radio"
                          name="modo_pago_edicion"
                          checked={modoPagoEdicion === 'unico'}
                          onChange={() => setModoPagoEdicion('unico')}
                          disabled={guardandoMetodoPagoEdicion}
                        />
                        Pago único
                      </label>
                      <label className={pedidoStyles.radioLabel}>
                        <input
                          type="radio"
                          name="modo_pago_edicion"
                          checked={modoPagoEdicion === 'dividido'}
                          onChange={() => setModoPagoEdicion('dividido')}
                          disabled={guardandoMetodoPagoEdicion}
                        />
                        Pago dividido
                      </label>
                    </div>
                  </fieldset>
                  {modoPagoEdicion === 'unico' ? (
                    <div className={pedidoStyles.formGroup}>
                      <label className={pedidoStyles.formLabel} htmlFor="edicion-metodo-pago">
                        Forma de pago
                      </label>
                      <select
                        id="edicion-metodo-pago"
                        className={pedidoStyles.formSelect}
                        value={idMetodoPagoEdicion}
                        onChange={(e) => setIdMetodoPagoEdicion(Number(e.target.value))}
                        disabled={guardandoMetodoPagoEdicion}
                      >
                        {METODOS_PAGO_OPCIONES.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div className={pedidoStyles.pagoSplitGrid}>
                      {METODOS_PAGO_OPCIONES.map((m) => (
                        <div key={m.id} className={pedidoStyles.pagoSplitRow}>
                          <span className={pedidoStyles.formLabel}>{m.label}</span>
                          <input
                            type="number"
                            min={0}
                            step={0.01}
                            className={pedidoStyles.formInput}
                            placeholder="0.00"
                            value={montosPagoEdicion[m.id]}
                            onChange={(e) =>
                              setMontosPagoEdicion((prev) => ({
                                ...prev,
                                [m.id]: e.target.value,
                              }))
                            }
                            disabled={guardandoMetodoPagoEdicion}
                            aria-label={`Monto ${m.label}`}
                          />
                        </div>
                      ))}
                      <p
                        className={[
                          pedidoStyles.pagoSplitTotalHint,
                          Math.abs(sumaMontosPagoEdicion - Number(pedidoEdicion.total || 0)) > 0.01
                            ? pedidoStyles.pagoSplitTotalHintError
                            : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                      >
                        Suma: ${sumaMontosPagoEdicion.toFixed(2)} · Total pedido: $
                        {Number(pedidoEdicion.total || 0).toFixed(2)}
                      </p>
                    </div>
                  )}
                  <div className={pedidoStyles.formActions} style={{ marginTop: 10 }}>
                    <button
                      type="button"
                      className={pedidoStyles.primaryButton}
                      disabled={guardandoMetodoPagoEdicion || pagoEdicionSinCambios}
                      onClick={handleGuardarPagoEdicion}
                    >
                      {guardandoMetodoPagoEdicion ? 'Guardando…' : 'Guardar pago'}
                    </button>
                  </div>
                </div>

                <div className={pedidoStyles.lineasSection} style={{ marginBottom: 8 }}>
                  <h3 className={pedidoStyles.subsectionTitle}>Notas de impresión</h3>
                  <div className={pedidoStyles.formGroup}>
                    <label className={pedidoStyles.formLabel} htmlFor="edicion-notas-pedido">
                      Notas / especificaciones
                    </label>
                    <textarea
                      id="edicion-notas-pedido"
                      className={pedidoStyles.formTextarea}
                      rows={4}
                      maxLength={500}
                      placeholder="Alergias, instrucciones para cocina, datos de entrega o peticiones especiales"
                      value={formEnvioEdicion.notas}
                      onChange={(e) =>
                        setFormEnvioEdicion((prev) => ({
                          ...prev,
                          notas: e.target.value,
                        }))
                      }
                      disabled={guardandoEnvioEdicion}
                    />
                    <p className={pedidoStyles.formHint}>
                      Estas notas también se incluyen en la comanda impresa cuando existan.
                    </p>
                  </div>
                </div>

                <div className={pedidoStyles.lineasSection}>
                  <div className={pedidoStyles.lineasMeta}>
                    <h3 className={pedidoStyles.subsectionTitle}>Orden</h3>
                    <div className={pedidoStyles.lineasMetaEnd}>
                      <button
                        type="button"
                        className={pedidoStyles.printComandaBtn}
                        disabled={!!lineaBusyKey || loadingLineas}
                        onClick={() => handleImprimirComanda(pedidoEdicion, lineasPedido)}
                      >
                        <PrinterIcon aria-hidden />
                        Imprimir
                      </button>
                      <span className={pedidoStyles.lineasTotal}>
                        ${Number(pedidoEdicion.total || 0).toFixed(2)}
                      </span>
                    </div>
                  </div>
                  <div className={pedidoStyles.scrollTableTall}>
                    <Table
                      columns={lineaColumns}
                      data={lineasPedido}
                      rowKey={(row) => `${row.id_pedido}-${row.id_producto}`}
                      emptyMessage={loadingLineas ? 'Cargando…' : 'Vacío'}
                    />
                  </div>
                </div>

                <div className={pedidoStyles.catalogMenuPanel} aria-label="Menú de categorías y productos">
                  <div className={pedidoStyles.catalogFilterRow}>
                    <label className={pedidoStyles.formLabel} htmlFor="filtro-nombre-producto">
                      Buscar producto por nombre
                    </label>
                    <input
                      id="filtro-nombre-producto"
                      type="search"
                      className={pedidoStyles.formInput}
                      placeholder="Ej. tacos, refresco…"
                      value={filtroNombreProducto}
                      onChange={(e) => setFiltroNombreProducto(e.target.value)}
                      aria-label="Filtrar productos del menú por nombre"
                    />
                  </div>
                  {enModoBusquedaProducto && (
                    <>
                      <p className={pedidoStyles.catalogSearchTitle}>
                        {productosBusquedaGlobal.length === 1
                          ? '1 producto encontrado'
                          : `${productosBusquedaGlobal.length} productos encontrados`}
                      </p>
                      <div
                        className={`${pedidoStyles.menuCardsGrid} ${pedidoStyles.menuCardsGridProducts}`}
                        role="list"
                        aria-label="Resultados de búsqueda de productos"
                      >
                        {productosBusquedaGlobal.length === 0 ? (
                          <p className={pedidoStyles.catalogEmpty}>
                            Ningún producto coincide con la búsqueda.
                          </p>
                        ) : (
                          productosBusquedaGlobal.map((prod) => tarjetaProductoCatalogo(prod))
                        )}
                      </div>
                    </>
                  )}

                  {!enModoBusquedaProducto && catalogoPaso === 'categorias' && (
                    <div
                      className={pedidoStyles.menuCardsGrid}
                      role="list"
                      aria-label="Categorías con productos"
                    >
                      {categoriasConProductosFiltradas.length === 0 ? (
                        <p className={pedidoStyles.catalogEmpty}>—</p>
                      ) : (
                        categoriasConProductosFiltradas.map((cat) => {
                          const n = productos.filter(
                            (pr) =>
                              String(pr.id_categoria) === String(cat.id_categoria) &&
                              productoCoincideNombre(pr, filtroNombreProductoNorm)
                          ).length;
                          return (
                            <button
                              key={cat.id_categoria}
                              type="button"
                              role="listitem"
                              className={pedidoStyles.categoryMenuCard}
                              onClick={() => {
                                setCategoriaMenuSeleccionada({
                                  id_categoria: cat.id_categoria,
                                  nombre: cat.nombre,
                                });
                                setCatalogoPaso('productos');
                              }}
                            >
                              <p className={pedidoStyles.categoryMenuCardName}>{cat.nombre}</p>
                              <p className={pedidoStyles.categoryMenuCardCount}>{n}</p>
                            </button>
                          );
                        })
                      )}
                    </div>
                  )}

                  {!enModoBusquedaProducto && catalogoPaso === 'productos' && categoriaMenuSeleccionada && (
                    <>
                      <div className={pedidoStyles.catalogBackRow}>
                        <button
                          type="button"
                          className={pedidoStyles.catalogBackBtn}
                          onClick={() => {
                            setCatalogoPaso('categorias');
                            setCategoriaMenuSeleccionada(null);
                          }}
                        >
                          <ArrowLeftIcon aria-hidden />
                          Categorías
                        </button>
                        <h4 className={pedidoStyles.catalogContextTitle}>
                          {categoriaMenuSeleccionada.nombre}
                        </h4>
                      </div>
                      <div
                        className={`${pedidoStyles.menuCardsGrid} ${pedidoStyles.menuCardsGridProducts}`}
                        role="list"
                        aria-label="Productos de la categoría"
                      >
                        {productosDeCategoriaMenuFiltrados.length === 0 ? (
                          <p className={pedidoStyles.catalogEmpty}>
                            {filtroNombreProductoNorm
                              ? 'Ningún producto coincide con la búsqueda.'
                              : '—'}
                          </p>
                        ) : (
                          productosDeCategoriaMenuFiltrados.map((prod) =>
                            tarjetaProductoCatalogo(prod)
                          )
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {modalNuevoPedido && !esRepartidor && (
        <div
          className={`${pedidoStyles.modalOverlay} ${pedidoStyles.modalOverlayNuevoPedido}`}
          role="presentation"
          onClick={() => {
            setModalNuevoPedido(false);
            resetFormNuevoPedido();
          }}
        >
          <div
            className={pedidoStyles.modalBox}
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-nuevo-pedido-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="modal-nuevo-pedido-title" className={pedidoStyles.modalTitle}>
              Nuevo pedido
            </h2>
            <form onSubmit={handleSubmitPedido}>
              <div className={pedidoStyles.formGroup}>
                <label className={pedidoStyles.formLabel} htmlFor="pedido-nombre-cliente">
                  Nombre del cliente *
                </label>
                <input
                  id="pedido-nombre-cliente"
                  type="text"
                  className={pedidoStyles.formInput}
                  value={formPedido.nombre_cliente}
                  onChange={(e) =>
                    setFormPedido({ ...formPedido, nombre_cliente: e.target.value })
                  }
                  required
                />
              </div>

              <div className={pedidoStyles.formGroup}>
                <label className={pedidoStyles.formLabel} htmlFor="pedido-metodo-pago">
                  Método de pago
                </label>
                <select
                  id="pedido-metodo-pago"
                  className={pedidoStyles.formSelect}
                  value={formPedido.id_metodo_pago}
                  onChange={(e) =>
                    setFormPedido({
                      ...formPedido,
                      id_metodo_pago: Number(e.target.value),
                    })
                  }
                >
                  {METODOS_PAGO_OPCIONES.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className={pedidoStyles.formGroup}>
                <label className={pedidoStyles.formLabel} htmlFor="pedido-notas">
                  Notas del pedido
                </label>
                <textarea
                  id="pedido-notas"
                  className={pedidoStyles.formTextarea}
                  rows={4}
                  maxLength={500}
                  placeholder="Alergias, peticiones especiales, instrucciones de entrega o detalles para cocina"
                  value={formPedido.notas}
                  onChange={(e) =>
                    setFormPedido({
                      ...formPedido,
                      notas: e.target.value,
                    })
                  }
                />
                <p className={pedidoStyles.formHint}>
                  Opcional. Se imprimen en la comanda junto al número consecutivo del día (se reinicia cada
                  jornada). Ej.: alergias o peticiones especiales.
                </p>
              </div>

              <fieldset className={pedidoStyles.formFieldset}>
                <legend className={pedidoStyles.formLegend}>Tipo de entrega</legend>
                <div className={pedidoStyles.radioRow}>
                  <label className={pedidoStyles.radioLabel}>
                    <input
                      type="radio"
                      name="tipo_entrega"
                      checked={formPedido.tipo_entrega === 'pickup'}
                      onChange={() =>
                        setFormPedido((prev) => ({
                          ...prev,
                          tipo_entrega: 'pickup',
                        }))
                      }
                    />
                    Pick up (recoger en local)
                  </label>
                  <label className={pedidoStyles.radioLabel}>
                    <input
                      type="radio"
                      name="tipo_entrega"
                      checked={formPedido.tipo_entrega === 'envio'}
                      onChange={() =>
                        setFormPedido((prev) => ({ ...prev, tipo_entrega: 'envio' }))
                      }
                    />
                    Envío a domicilio
                  </label>
                </div>
              </fieldset>

              {formPedido.tipo_entrega === 'pickup' && (
                <>
                  <p className={pedidoStyles.formHint} style={{ marginTop: 8 }}>
                    Opcional: asigna repartidor y cargo de envío aunque sea recogida en local (o déjalo
                    vacío y edítalo después).
                  </p>
                  <div className={pedidoStyles.formGroup}>
                    <label className={pedidoStyles.formLabel} htmlFor="pedido-repartidor-pickup">
                      Repartidor (opcional)
                    </label>
                    <select
                      id="pedido-repartidor-pickup"
                      className={pedidoStyles.formSelect}
                      value={formPedido.id_colaborador_repartidor}
                      onChange={(e) =>
                        setFormPedido({
                          ...formPedido,
                          id_colaborador_repartidor: e.target.value,
                        })
                      }
                      disabled={loadingRepartidores}
                    >
                      <option value="">
                        {loadingRepartidores ? 'Cargando…' : '— Ninguno —'}
                      </option>
                      {repartidoresOpciones.map((r) => (
                        <option key={r.id_colaborador} value={r.id_colaborador}>
                          {`${r.nombre || ''} ${r.apellido || ''}`.trim() || `ID ${r.id_colaborador}`}
                        </option>
                      ))}
                    </select>
                  </div>
                  {Number(formPedido.id_colaborador_repartidor) > 0 ? (
                    <div className={pedidoStyles.formGroup}>
                      <label className={pedidoStyles.formLabel} htmlFor="pedido-costo-envio-pickup">
                        Precio de envío
                      </label>
                      <input
                        id="pedido-costo-envio-pickup"
                        type="number"
                        min={0}
                        step={0.01}
                        className={pedidoStyles.formInput}
                        placeholder="0.00"
                        value={formPedido.costo_envio}
                        onChange={(e) =>
                          setFormPedido({ ...formPedido, costo_envio: e.target.value })
                        }
                      />
                    </div>
                  ) : null}
                </>
              )}

              {formPedido.tipo_entrega === 'envio' && (
                <>
                  <div className={pedidoStyles.formGroup}>
                    <label className={pedidoStyles.formLabel} htmlFor="pedido-repartidor">
                      Repartidor *
                    </label>
                    <select
                      id="pedido-repartidor"
                      className={pedidoStyles.formSelect}
                      value={formPedido.id_colaborador_repartidor}
                      onChange={(e) =>
                        setFormPedido({
                          ...formPedido,
                          id_colaborador_repartidor: e.target.value,
                        })
                      }
                      disabled={loadingRepartidores}
                      required={formPedido.tipo_entrega === 'envio'}
                    >
                      <option value="">
                        {loadingRepartidores ? 'Cargando…' : '— Selecciona repartidor —'}
                      </option>
                      {repartidoresOpciones.map((r) => (
                        <option key={r.id_colaborador} value={r.id_colaborador}>
                          {`${r.nombre || ''} ${r.apellido || ''}`.trim() || `ID ${r.id_colaborador}`}
                        </option>
                      ))}
                    </select>
                    {!loadingRepartidores && repartidoresOpciones.length === 0 ? (
                      <p className={pedidoStyles.formHint}>
                        No hay repartidores. En gestión de usuarios, asigna la posición Repartidor o marca
                        &quot;es repartidor&quot; en el colaborador.
                      </p>
                    ) : null}
                  </div>
                  <div className={pedidoStyles.formGroup}>
                    <label className={pedidoStyles.formLabel} htmlFor="pedido-costo-envio">
                      Precio de envío *
                    </label>
                    <input
                      id="pedido-costo-envio"
                      type="number"
                      min={0}
                      step={0.01}
                      className={pedidoStyles.formInput}
                      placeholder="0.00"
                      value={formPedido.costo_envio}
                      onChange={(e) =>
                        setFormPedido({ ...formPedido, costo_envio: e.target.value })
                      }
                    />
                  </div>
                </>
              )}

              <div className={pedidoStyles.formActions}>
                <button
                  type="button"
                  className={pedidoStyles.secondaryButton}
                  onClick={() => {
                    setModalNuevoPedido(false);
                    resetFormNuevoPedido();
                  }}
                >
                  Cancelar
                </button>
                <button type="submit" className={pedidoStyles.primaryButton}>
                  Crear pedido
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default UserPedidos;
