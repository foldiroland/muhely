import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useAuth } from '../context/AuthContext';
import api from '../api/axios';
import './Dashboard.css';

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

  // Új szerelés űrlap állapotok
  const [selectedCarId, setSelectedCarId] = useState('');
  const [repairType, setRepairType] = useState('');
  const [notes, setNotes] = useState('');
  const [cost, setCost] = useState('');

  // Szűrők
  const [filterPlate, setFilterPlate] = useState('');
  const [filterOwner, setFilterOwner] = useState('');

  // Visszajelző üzenet
  const [message, setMessage] = useState({ text: '', isError: false });

  // Adatok betöltése a szerverről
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
    } catch (err) {
      logout();
      navigate('/login');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const showMessage = (text, isError = false) => {
    setMessage({ text, isError });
    setTimeout(() => setMessage({ text: '', isError: false }), 4000);
  };

  // 1. Új autó mentése
  const handleAddCar = async (e) => {
    e.preventDefault();
    try {
      await api.post('/cars', {
        license_plate: licensePlate,
        owner_name: ownerName,
        car_model: carModel,
      });
      setLicensePlate('');
      setOwnerName('');
      setCarModel('');
      showMessage('Új autó sikeresen rögzítve!');
      loadData();
    } catch (err) {
      showMessage(err.response?.data?.message || 'Hiba az autó mentésekor!', true);
    }
  };

  // 2. Új szerelés mentése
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
      loadData();
    } catch (err) {
      showMessage(err.response?.data?.message || 'Hiba a szerelés mentésekor!', true);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  // Egyedi tulajdonos nevek kigyűjtése a legördülő szűrőhöz
  const uniqueOwners = [...new Set(cars.map((car) => car.owner_name))].sort();

  // Szűrt szerelések listája
  const filteredRepairs = repairs.filter((item) => {
    const matchesPlate = item.license_plate
      .toLowerCase()
      .includes(filterPlate.toLowerCase().trim());
    const matchesOwner = filterOwner === '' || item.owner_name === filterOwner;
    return matchesPlate && matchesOwner;
  });

  // Szűrt lista összköltsége
  const totalCost = filteredRepairs.reduce((sum, item) => sum + Number(item.cost), 0);

  return (
    <div>
      {/* Navigációs sáv */}
      <nav className="navbar">
        <div className="navbar-brand">
          <span>
            🔧 MŰHELY<span className="brand-accent">PRO</span>
          </span>
        </div>
        <div className="navbar-user">
          {user && <span className="user-badge">👤 {user.username}</span>}
          <button onClick={handleLogout} className="logout-btn">
            Kijelentkezés
          </button>
        </div>
      </nav>

      <main className="dashboard-container">
        {message.text && (
          <div className={`feedback-msg ${message.isError ? 'feedback-error' : ''}`}>
            {message.text}
          </div>
        )}

        {/* Rögzítő űrlapok */}
        <div className="forms-grid">
          {/* 1. Új autó felvétele */}
          <div className="form-card">
            <h3>1. Új autó felvétele</h3>
            <form onSubmit={handleAddCar} className="workshop-form">
              <div>
                <label>Rendszám</label>
                <input
                  type="text"
                  placeholder="pl. AA-BC-123"
                  value={licensePlate}
                  onChange={(e) => setLicensePlate(e.target.value)}
                  required
                />
              </div>
              <div>
                <label>Tulajdonos neve</label>
                <input
                  type="text"
                  placeholder="pl. Nagy Péter"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  required
                />
              </div>
              <div>
                <label>Autó típusa</label>
                <input
                  type="text"
                  placeholder="pl. Volkswagen Golf VII 1.6 TDI"
                  value={carModel}
                  onChange={(e) => setCarModel(e.target.value)}
                  required
                />
              </div>
              <button type="submit" className="primary-action-btn">
                + Autó mentése
              </button>
            </form>
          </div>

          {/* 2. Új szerelés felvétele */}
          <div className="form-card">
            <h3>2. Szerelés felvétele meglévő autóhoz</h3>
            <form onSubmit={handleAddRepair} className="workshop-form">
              <div>
                <label>Válassz autót (Rendszám - Tulajdonos)</label>
                <select
                  value={selectedCarId}
                  onChange={(e) => setSelectedCarId(e.target.value)}
                  required
                >
                  <option value="">-- Válassz a felvett autók közül --</option>
                  {cars.map((car) => (
                    <option key={car.id} value={car.id}>
                      {car.license_plate} — {car.owner_name} ({car.car_model})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label>Szerelés típusa</label>
                <input
                  type="text"
                  placeholder="pl. Olajcsere, vezérléscsere, fékjavítás"
                  value={repairType}
                  onChange={(e) => setRepairType(e.target.value)}
                  required
                />
              </div>
              <div>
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
              <div>
                <label>Megjegyzés</label>
                <textarea
                  rows="2"
                  placeholder="Felhasznált alkatrészek, észrevételek..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
              <button type="submit" className="primary-action-btn">
                + Szerelés rögzítése
              </button>
            </form>
          </div>
        </div>

        {/* Szerviznapló és szűrés */}
        <div className="section-card">
          <div className="section-header">
            <h2>Szerviznapló ({filteredRepairs.length} bejegyzés)</h2>
            <div style={{ fontWeight: '700', color: '#e65100', fontSize: '1.1rem' }}>
              Összesen: {totalCost.toLocaleString('hu-HU')} Ft
            </div>
          </div>

          {/* Szűrősáv */}
          <div className="filter-bar">
            <div className="filter-item">
              <label>Keresés rendszám alapján</label>
              <input
                type="text"
                placeholder="Írd be a rendszámot..."
                value={filterPlate}
                onChange={(e) => setFilterPlate(e.target.value)}
              />
            </div>

            <div className="filter-item">
              <label>Szűrés ügyfél neve alapján</label>
              <select
                value={filterOwner}
                onChange={(e) => setFilterOwner(e.target.value)}
              >
                <option value="">-- Összes ügyfél --</option>
                {uniqueOwners.map((owner) => (
                  <option key={owner} value={owner}>
                    {owner}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Táblázat */}
          <table className="workshop-table">
            <thead>
              <tr>
                <th>Rendszám</th>
                <th>Tulajdonos</th>
                <th>Jármű</th>
                <th>Szerelés típusa</th>
                <th>Megjegyzés</th>
                <th>Összeg</th>
              </tr>
            </thead>
            <tbody>
              {filteredRepairs.length === 0 ? (
                <tr>
                  <td
                    colSpan="6"
                    style={{ textAlign: 'center', color: '#64748b', padding: '30px' }}
                  >
                    Nincs a szűrésnek megfelelő szerelési bejegyzés.
                  </td>
                </tr>
              ) : (
                filteredRepairs.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <span className="plate-badge">{item.license_plate}</span>
                    </td>
                    <td>
                      <strong>{item.owner_name}</strong>
                    </td>
                    <td>{item.car_model}</td>
                    <td>{item.repair_type}</td>
                    <td>{item.notes || '-'}</td>
                    <td className="cost-cell">
                      {Number(item.cost).toLocaleString('hu-HU')} Ft
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
