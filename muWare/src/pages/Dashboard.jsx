import { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router';
import { useAuth } from '../context/AuthContext';
import api from '../api/axios';
import './Dashboard.css';

const BACKEND_URL = 'http://localhost:5000';

// Magyar rendszám automatikus formázása (régi: ASD-123, új: AA-BB-123)
function formatLicensePlate(input) {
  const clean = input.toUpperCase().replace(/[^A-Z0-9]/g, '');

  // Új típusú rendszám: 4 betű + max 3 szám (pl. AABB123 -> AA-BB-123)
  if (/^[A-Z]{4}/.test(clean)) {
    const letters = clean.slice(0, 4);
    const numbers = clean.slice(4).replace(/[^0-9]/g, '').slice(0, 3);
    const part1 = letters.slice(0, 2);
    const part2 = letters.slice(2, 4);
    return numbers.length > 0 ? `${part1}-${part2}-${numbers}` : `${part1}-${part2}`;
  }

  // Régi típusú rendszám: 3 betű + max 3 szám (pl. ASD123 -> ASD-123)
  if (/^[A-Z]{3}/.test(clean)) {
    const letters = clean.slice(0, 3);
    const numbers = clean.slice(3).replace(/[^0-9]/g, '').slice(0, 3);
    return numbers.length > 0 ? `${letters}-${numbers}` : letters;
  }

  // Gépelés eleje (első 1-2 karakter csak betű lehet)
  return clean.replace(/[^A-Z]/g, '').slice(0, 4);
}

// Keresőmező formázása (ha betűvel kezdődik, rendszámként formázza; ha számmal, engedi a számkeresést)
function formatFilterPlate(input) {
  const clean = input.toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (/^[A-Z]/.test(clean)) {
    return formatLicensePlate(clean);
  }
  return clean.replace(/[^0-9]/g, '').slice(0, 3);
}

// Teljes magyar rendszám formátum ellenőrzése
function isValidHungarianPlate(plate) {
  return /^([A-Z]{3}-[0-9]{3}|[A-Z]{2}-[A-Z]{2}-[0-9]{3})$/.test(plate);
}

export default function Dashboard() {
  const { logout } = useAuth();
  const navigate = useNavigate();

  const [user, setUser] = useState(null);

  // Adatbázisból érkező listák
  const [cars, setCars] = useState([]);
  const [repairs, setRepairs] = useState([]);

  // Új autó űrlap állapotok
  const [licensePlate, setLicensePlate] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [carModel, setCarModel] = useState('');

  // Új autó dokumentumok és kamera
  const [attachedDocs, setAttachedDocs] = useState([]);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  // Meglévő autó dokumentum megtekintő és utólagos feltöltő modal
  const [viewingDocs, setViewingDocs] = useState(null);
  const [modalDocs, setModalDocs] = useState([]);
  const [isModalCameraOpen, setIsModalCameraOpen] = useState(false);
  const [isUploadingModal, setIsUploadingModal] = useState(false);
  const modalVideoRef = useRef(null);
  const modalStreamRef = useRef(null);

  // Új szerelés űrlap állapotok
  const [selectedCarId, setSelectedCarId] = useState('');
  const [repairType, setRepairType] = useState('');
  const [notes, setNotes] = useState('');
  const [cost, setCost] = useState('');

  // Szűrők
  const [filterPlate, setFilterPlate] = useState('');
  const [filterOwner, setFilterOwner] = useState('');

  // Visszajelző üzenet
  const [message, setMessage] = useState({
    text: '',
    isError: false,
  });

  // Adatok betöltése
  const loadData = async () => {
    try {
      const [profileRes, carsRes, repairsRes] = await Promise.all([
        api.get('/profile'),
        api.get('/cars'),
        api.get('/repairs'),
      ]);

      setUser(profileRes.data.user);
      setCars(carsRes.data);
      setRepairs(repairsRes.data);
      return repairsRes.data;
    } catch (err) {
      logout();
      navigate('/login');
      return [];
    }
  };

  useEffect(() => {
    loadData();

    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
      if (modalStreamRef.current) {
        modalStreamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  const showMessage = (text, isError = false) => {
    setMessage({ text, isError });
    setTimeout(() => {
      setMessage({ text: '', isError: false });
    }, 4000);
  };

  // -----------------------------------------
  // KAMERA ÉS FÁJLKEZELÉS (ÚJ AUTÓ ŰRLAP)
  // -----------------------------------------

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });

      streamRef.current = stream;
      setIsCameraOpen(true);

      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 100);
    } catch (err) {
      showMessage(
        'Nem sikerült elérni a kamerát! Ellenőrizd a böngésző engedélyeit.',
        true
      );
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setIsCameraOpen(false);
  };

  const takePhoto = () => {
    if (!videoRef.current) return;
    const video = videoRef.current;

    if (!video.videoWidth || !video.videoHeight) {
      showMessage('A kamera még nem áll készen!', true);
      return;
    }

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        if (blob) {
          const file = new File([blob], `kamera_${Date.now()}.jpg`, {
            type: 'image/jpeg',
          });
          const preview = URL.createObjectURL(file);
          setAttachedDocs((prev) => [...prev, { file, preview }]);
          showMessage('Fotó elkészítve és csatolva!');
        }
      },
      'image/jpeg',
      0.85
    );
  };

  const handleFileSelect = (e) => {
    const files = Array.from(e.target.files);
    const newDocs = files.map((file) => ({
      file,
      preview: URL.createObjectURL(file),
    }));
    setAttachedDocs((prev) => [...prev, ...newDocs]);
    e.target.value = '';
  };

  const removeAttachedDoc = (indexToRemove) => {
    setAttachedDocs((prev) => {
      URL.revokeObjectURL(prev[indexToRemove].preview);
      return prev.filter((_, idx) => idx !== indexToRemove);
    });
  };

  // -----------------------------------------
  // KAMERA ÉS FÁJLKEZELÉS (UTÓLAGOS MODAL)
  // -----------------------------------------

  const openDocsModal = (item) => {
    stopCamera();
    setViewingDocs({
      carId: item.car_id,
      plate: item.license_plate,
      owner: item.owner_name,
      docs: item.documents || [],
    });
  };

  const stopModalCamera = () => {
    if (modalStreamRef.current) {
      modalStreamRef.current.getTracks().forEach((track) => track.stop());
      modalStreamRef.current = null;
    }
    setIsModalCameraOpen(false);
  };

  const closeDocsModal = () => {
    stopModalCamera();
    modalDocs.forEach((doc) => URL.revokeObjectURL(doc.preview));
    setModalDocs([]);
    setViewingDocs(null);
  };

  const startModalCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });

      modalStreamRef.current = stream;
      setIsModalCameraOpen(true);

      setTimeout(() => {
        if (modalVideoRef.current) {
          modalVideoRef.current.srcObject = stream;
        }
      }, 100);
    } catch (err) {
      showMessage(
        'Nem sikerült elérni a kamerát! Ellenőrizd a böngésző engedélyeit.',
        true
      );
    }
  };

  const takeModalPhoto = () => {
    if (!modalVideoRef.current) return;
    const video = modalVideoRef.current;

    if (!video.videoWidth || !video.videoHeight) {
      showMessage('A kamera még nem áll készen!', true);
      return;
    }

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        if (blob) {
          const file = new File([blob], `utolagos_${Date.now()}.jpg`, {
            type: 'image/jpeg',
          });
          const preview = URL.createObjectURL(file);
          setModalDocs((prev) => [...prev, { file, preview }]);
          showMessage('Fotó elkészítve!');
        }
      },
      'image/jpeg',
      0.85
    );
  };

  const handleModalFileSelect = (e) => {
    const files = Array.from(e.target.files);
    const newDocs = files.map((file) => ({
      file,
      preview: URL.createObjectURL(file),
    }));
    setModalDocs((prev) => [...prev, ...newDocs]);
    e.target.value = '';
  };

  const removeModalDoc = (indexToRemove) => {
    setModalDocs((prev) => {
      URL.revokeObjectURL(prev[indexToRemove].preview);
      return prev.filter((_, idx) => idx !== indexToRemove);
    });
  };

  const handleUploadModalDocs = async () => {
    if (!viewingDocs || modalDocs.length === 0) return;

    setIsUploadingModal(true);
    try {
      const formData = new FormData();
      modalDocs.forEach((doc) => {
        formData.append('documents', doc.file);
      });

      await api.post(`/cars/${viewingDocs.carId}/documents`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });

      modalDocs.forEach((doc) => URL.revokeObjectURL(doc.preview));
      setModalDocs([]);
      stopModalCamera();

      showMessage('Új dokumentumok sikeresen hozzáadva az autóhoz!');

      const updatedRepairs = await loadData();
      const updatedCarRow = updatedRepairs.find(
        (r) => r.car_id === viewingDocs.carId
      );
      if (updatedCarRow) {
        setViewingDocs((prev) => ({
          ...prev,
          docs: updatedCarRow.documents || [],
        }));
      }
    } catch (err) {
      showMessage(
        err.response?.data?.message || 'Hiba a dokumentumok feltöltésekor!',
        true
      );
    } finally {
      setIsUploadingModal(false);
    }
  };

  // -----------------------------------------
  // ÚJ AUTÓ FELVÉTELE
  // -----------------------------------------

  const handleAddCar = async (e) => {
    e.preventDefault();

    const formattedPlate = formatLicensePlate(licensePlate);
    if (!isValidHungarianPlate(formattedPlate)) {
      showMessage(
        'Érvénytelen rendszám formátum! Használj ABC-123 vagy AA-BB-123 formátumot.',
        true
      );
      return;
    }

    try {
      const formData = new FormData();
      formData.append('license_plate', formattedPlate);
      formData.append('owner_name', ownerName);
      formData.append('car_model', carModel);

      attachedDocs.forEach((doc) => {
        formData.append('documents', doc.file);
      });

      await api.post('/cars', formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });

      attachedDocs.forEach((doc) => URL.revokeObjectURL(doc.preview));
      setAttachedDocs([]);
      stopCamera();
      setLicensePlate('');
      setOwnerName('');
      setCarModel('');

      showMessage('Új autó és dokumentumok sikeresen rögzítve!');
      await loadData();
    } catch (err) {
      showMessage(
        err.response?.data?.message || 'Hiba az autó mentésekor!',
        true
      );
    }
  };

  // -----------------------------------------
  // ÚJ SZERELÉS FELVÉTELE
  // -----------------------------------------

  const handleAddRepair = async (e) => {
    e.preventDefault();

    if (!selectedCarId) {
      showMessage('Válassz ki egy autót a listából!', true);
      return;
    }

    try {
      await api.post('/repairs', {
        car_id: selectedCarId,
        repair_type: repairType,
        notes,
        cost,
      });

      setSelectedCarId('');
      setRepairType('');
      setNotes('');
      setCost('');

      showMessage('Szerelés sikeresen felvéve!');
      await loadData();
    } catch (err) {
      showMessage(
        err.response?.data?.message || 'Hiba a szerelés mentésekor!',
        true
      );
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  // -----------------------------------------
  // SZŰRÉS ÉS ÖSSZESÍTÉS
  // -----------------------------------------

  const uniqueOwners = [
    ...new Set(cars.map((car) => car.owner_name)),
  ].sort();

  const filteredRepairs = repairs.filter((item) => {
    const dbPlate = (item.license_plate || '').toUpperCase();
    const cleanDbPlate = dbPlate.replace(/-/g, '');
    const search = filterPlate.trim().toUpperCase();
    const cleanSearch = search.replace(/-/g, '');

    const matchesPlate =
      search === '' ||
      dbPlate.includes(search) ||
      cleanDbPlate.includes(cleanSearch);

    const matchesOwner =
      filterOwner === '' || item.owner_name === filterOwner;

    return matchesPlate && matchesOwner;
  });

  const hasActiveFilter = filterPlate.trim() !== '' || filterOwner !== '';

  const resetFilters = () => {
    setFilterPlate('');
    setFilterOwner('');
  };

  const totalCost = filteredRepairs.reduce(
    (sum, item) => sum + Number(item.cost || 0),
    0
  );

  // -----------------------------------------
  // FELÜLET
  // -----------------------------------------

  return (
    <div className="dashboard-wrapper">
      {/* Navigációs sáv */}
      <nav className="navbar">
        <div className="navbar-brand">
          <span>
            🔧 MŰHELY<span className="brand-accent">PRO</span>
          </span>
        </div>

        <div className="navbar-user">
          {user && <span className="user-badge">👤 {user.username}</span>}
          <button onClick={handleLogout} className="btn-logout">
            Kijelentkezés
          </button>
        </div>
      </nav>

      <main className="dashboard-container">
        {message.text && (
          <div
            className={`feedback-msg ${
              message.isError ? 'feedback-error' : ''
            }`}
          >
            {message.text}
          </div>
        )}

        {/* RÖGZÍTŐ ŰRLAPOK */}
        <div className="forms-grid">
          {/* 1. Új autó felvétele */}
          <div className="form-card">
            <h3>1. Új autó felvétele</h3>

            <form onSubmit={handleAddCar} className="workshop-form">
              <div className="form-group">
                <label>Rendszám</label>
                <input
                  type="text"
                  placeholder="pl. ASD-123 vagy AA-BB-123"
                  maxLength={9}
                  value={licensePlate}
                  onChange={(e) =>
                    setLicensePlate(formatLicensePlate(e.target.value))
                  }
                  required
                />
              </div>

              <div className="form-group">
                <label>Tulajdonos neve</label>
                <input
                  type="text"
                  placeholder="pl. Nagy Péter"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label>Autó típusa</label>
                <input
                  type="text"
                  placeholder="pl. Volkswagen Golf VII 1.6 TDI"
                  value={carModel}
                  onChange={(e) => setCarModel(e.target.value)}
                  required
                />
              </div>

              {/* Dokumentumok csatolása */}
              <div className="doc-upload-section">
                <label>Forgalmi / Egyéb dokumentumok (opcionális)</label>

                <div className="doc-buttons">
                  {!isCameraOpen ? (
                    <button
                      type="button"
                      onClick={startCamera}
                      className="btn-tool"
                    >
                      📷 Élő fotózás
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="btn-danger"
                    >
                      ✖ Kamera bezárása
                    </button>
                  )}

                  <label className="file-upload-label">
                    📁 Fájl kiválasztása
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={handleFileSelect}
                      style={{ display: 'none' }}
                    />
                  </label>
                </div>

                {isCameraOpen && (
                  <div className="camera-box">
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      className="camera-video"
                    />
                    <button
                      type="button"
                      onClick={takePhoto}
                      className="capture-btn"
                    >
                      📸 Fotó készítése
                    </button>
                  </div>
                )}

                {attachedDocs.length > 0 && (
                  <div className="preview-grid">
                    {attachedDocs.map((doc, index) => (
                      <div key={index} className="preview-item">
                        <img
                          src={doc.preview}
                          alt={`Dokumentum ${index + 1}`}
                        />
                        <button
                          type="button"
                          onClick={() => removeAttachedDoc(index)}
                          className="remove-preview-btn"
                          title="Kép törlése"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <button type="submit" className="submit-btn">
                + Autó mentése
              </button>
            </form>
          </div>

          {/* 2. Szerelés felvétele */}
          <div className="form-card">
            <h3>2. Szerelés felvétele meglévő autóhoz</h3>

            <form onSubmit={handleAddRepair} className="workshop-form">
              <div className="form-group">
                <label>Válassz autót (Rendszám - Tulajdonos)</label>
                <select
                  value={selectedCarId}
                  onChange={(e) => setSelectedCarId(e.target.value)}
                  required
                >
                  <option value="">-- Válassz a felvett autók közül --</option>
                  {cars.map((car) => (
                    <option
                      key={car.id || car.car_id}
                      value={car.id || car.car_id}
                    >
                      {car.license_plate} — {car.owner_name} ({car.car_model})
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label>Szerelés típusa</label>
                <input
                  type="text"
                  placeholder="pl. Olajcsere, vezérléscsere, fékjavítás"
                  value={repairType}
                  onChange={(e) => setRepairType(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label>Ráfordított pénzösszeg (Ft)</label>
                <input
                  type="number"
                  min="0"
                  placeholder="pl. 45000"
                  value={cost}
                  onChange={(e) => setCost(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label>Megjegyzés</label>
                <textarea
                  rows="2"
                  placeholder="Felhasznált alkatrészek, észrevételek..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>

              <button type="submit" className="submit-btn">
                + Szerelés rögzítése
              </button>
            </form>
          </div>
        </div>

        {/* SZERVIZNAPLÓ */}
        <div className="history-section">
          <div className="history-header">
            <div className="history-title-group">
              <h2>Szerviznapló</h2>
              <span className="count-badge">
                {filteredRepairs.length} bejegyzés
              </span>
            </div>

            <div className="total-badge">
              Összesen: <strong>{totalCost.toLocaleString('hu-HU')} Ft</strong>
            </div>
          </div>

          {/* Szűrősáv */}
          <div className="filter-bar">
            <div className="filter-group">
              <label>🔍 Keresés rendszám alapján</label>
              <input
                type="text"
                placeholder="pl. ASD-123 vagy AA-BB-123"
                maxLength={9}
                value={filterPlate}
                onChange={(e) =>
                  setFilterPlate(formatFilterPlate(e.target.value))
                }
              />
            </div>

            <div className="filter-group">
              <label>👤 Szűrés ügyfél neve alapján</label>
              <select
                value={filterOwner}
                onChange={(e) => setFilterOwner(e.target.value)}
              >
                <option value="">
                  -- Összes ügyfél ({uniqueOwners.length}) --
                </option>
                {uniqueOwners.map((owner) => (
                  <option key={owner} value={owner}>
                    {owner}
                  </option>
                ))}
              </select>
            </div>

            {hasActiveFilter && (
              <div className="filter-actions">
                <button
                  type="button"
                  onClick={resetFilters}
                  className="btn-reset-filter"
                >
                  ✖ Szűrők törlése
                </button>
              </div>
            )}
          </div>

          {/* Táblázat */}
          <div className="table-container">
            <table className="repair-table">
              <thead>
                <tr>
                  <th>Rendszám</th>
                  <th>Tulajdonos</th>
                  <th>Jármű</th>
                  <th>Szerelés típusa</th>
                  <th>Megjegyzés</th>
                  <th>Dokumentumok</th>
                  <th>Összeg</th>
                </tr>
              </thead>

              <tbody>
                {filteredRepairs.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="empty-row">
                      Nincs a szűrésnek megfelelő szerelési bejegyzés.
                    </td>
                  </tr>
                ) : (
                  filteredRepairs.map((item) => (
                    <tr
                      key={
                        item.id ? `repair-${item.id}` : `car-${item.car_id}`
                      }
                    >
                      <td>
                        <span className="plate-badge">
                          {item.license_plate}
                        </span>
                      </td>
                      <td className="owner-cell">{item.owner_name}</td>
                      <td className="model-cell">{item.car_model}</td>
                      <td>
                        {item.repair_type || (
                          <span
                            style={{ color: '#94a3b8', fontStyle: 'italic' }}
                          >
                            Nincs még szerelés rögzítve
                          </span>
                        )}
                      </td>
                      <td className="notes-cell">{item.notes || '-'}</td>

                      <td>
                        <div className="table-doc-actions">
                          {item.documents && item.documents.length > 0 && (
                            <button
                              type="button"
                              className="btn-docs-view"
                              onClick={() => openDocsModal(item)}
                            >
                              📁 Megtekintés ({item.documents.length})
                            </button>
                          )}

                          <button
                            type="button"
                            className="btn-docs-add"
                            onClick={() => openDocsModal(item)}
                            title="Új dokumentum fotózása vagy feltöltése"
                          >
                            + Fotó
                          </button>
                        </div>
                      </td>

                      <td className="cost-cell">
                        {Number(item.cost || 0).toLocaleString('hu-HU')} Ft
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>

      {/* DOKUMENTUMOK MEGTEKINTÉSE ÉS UTÓLAGOS HOZZÁADÁSA - MODAL */}
      {viewingDocs && (
        <div className="modal-overlay" onClick={closeDocsModal}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>
                Dokumentumok:{' '}
                <span className="plate-badge">{viewingDocs.plate}</span> (
                {viewingDocs.owner})
              </h3>

              <button
                type="button"
                className="close-modal-btn"
                onClick={closeDocsModal}
                title="Bezárás"
              >
                ×
              </button>
            </div>

            {/* Meglévő képek galériája */}
            {viewingDocs.docs.length === 0 ? (
              <p className="modal-empty-text">
                Ehhez az autóhoz még nincs feltöltött dokumentum.
              </p>
            ) : (
              <div className="modal-gallery">
                {viewingDocs.docs.map((doc) => (
                  <a
                    key={doc.id}
                    href={`${BACKEND_URL}${doc.file_path}`}
                    target="_blank"
                    rel="noreferrer"
                    className="modal-img-card"
                    title="Kattints a teljes mérethez"
                  >
                    <img
                      src={`${BACKEND_URL}${doc.file_path}`}
                      alt="Autó dokumentum"
                    />
                    <span>🔍 Teljes méret megnyitása</span>
                  </a>
                ))}
              </div>
            )}

            {/* Utólagos dokumentum hozzáadása szekció */}
            <div className="modal-upload-box">
              <h4>➕ Új dokumentum csatolása ehhez az autóhoz</h4>

              <div className="doc-buttons">
                {!isModalCameraOpen ? (
                  <button
                    type="button"
                    onClick={startModalCamera}
                    className="btn-tool"
                  >
                    📷 Élő fotózás
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={stopModalCamera}
                    className="btn-danger"
                  >
                    ✖ Kamera bezárása
                  </button>
                )}

                <label className="file-upload-label">
                  📁 Fájl kiválasztása
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleModalFileSelect}
                    style={{ display: 'none' }}
                  />
                </label>
              </div>

              {isModalCameraOpen && (
                <div className="camera-box">
                  <video
                    ref={modalVideoRef}
                    autoPlay
                    playsInline
                    className="camera-video"
                  />
                  <button
                    type="button"
                    onClick={takeModalPhoto}
                    className="capture-btn"
                  >
                    📸 Fotó készítése
                  </button>
                </div>
              )}

              {modalDocs.length > 0 && (
                <>
                  <div className="preview-grid">
                    {modalDocs.map((doc, index) => (
                      <div key={index} className="preview-item">
                        <img
                          src={doc.preview}
                          alt={`Új dokumentum ${index + 1}`}
                        />
                        <button
                          type="button"
                          onClick={() => removeModalDoc(index)}
                          className="remove-preview-btn"
                          title="Kép törlése"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={handleUploadModalDocs}
                    disabled={isUploadingModal}
                    className="submit-btn"
                    style={{ marginTop: '14px' }}
                  >
                    {isUploadingModal
                      ? 'Feltöltés folyamatban...'
                      : `💾 ${modalDocs.length} új kép mentése`}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
