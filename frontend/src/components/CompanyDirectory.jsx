import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Building2,
  CheckCircle2,
  MapPin,
  Zap,
  Plus,
  Search,
  SlidersHorizontal,
  RotateCcw,
  X,
  Briefcase,
  Sparkles,
  Compass
} from 'lucide-react';
import { getShortLocationLabel } from '../utils/resolveLocationName';
import CompanyCard from './CompanyCard';
import PersonalizeModal from './PersonalizeModal';
import DiscoveredPlacesMap from './DiscoveredPlacesMap';
import ClassyDropdown from './ClassyDropdown';
import { useAuth } from '../context/AuthContext';
import { useLocation, formatDistance, calculateDistanceKm } from '../context/LocationContext';
import { useModalScrollLock } from '../utils/useModalScrollLock';
import './CompanyDirectory.css';

const AVAILABLE_INDIAN_HUBS = [
  { slug: 'kolkata', name: 'Kolkata', state: 'West Bengal', tier: 1 },
  { slug: 'bengaluru', name: 'Bengaluru', state: 'Karnataka', tier: 1 },
  { slug: 'hyderabad', name: 'Hyderabad', state: 'Telangana', tier: 1 },
  { slug: 'pune', name: 'Pune', state: 'Maharashtra', tier: 1 },
  { slug: 'mumbai', name: 'Mumbai', state: 'Maharashtra', tier: 1 },
  { slug: 'gurgaon', name: 'Gurgaon / Gurugram', state: 'Haryana', tier: 1 },
  { slug: 'noida', name: 'Noida', state: 'Uttar Pradesh', tier: 1 },
  { slug: 'delhi-ncr', name: 'Delhi NCR', state: 'Delhi', tier: 1 },
  { slug: 'chennai', name: 'Chennai', state: 'Tamil Nadu', tier: 1 },
  { slug: 'ahmedabad', name: 'Ahmedabad', state: 'Gujarat', tier: 2 },
  { slug: 'kochi', name: 'Kochi', state: 'Kerala', tier: 2 },
  { slug: 'jaipur', name: 'Jaipur', state: 'Rajasthan', tier: 2 },
  { slug: 'indore', name: 'Indore', state: 'Madhya Pradesh', tier: 2 },
  { slug: 'chandigarh', name: 'Chandigarh', state: 'Punjab / Chandigarh', tier: 2 },
  { slug: 'coimbatore', name: 'Coimbatore', state: 'Tamil Nadu', tier: 2 },
  { slug: 'thiruvananthapuram', name: 'Thiruvananthapuram', state: 'Kerala', tier: 2 },
  { slug: 'bhubaneswar', name: 'Bhubaneswar', state: 'Odisha', tier: 2 },
  { slug: 'lucknow', name: 'Lucknow', state: 'Uttar Pradesh', tier: 2 },
  { slug: 'nagpur', name: 'Nagpur', state: 'Maharashtra', tier: 2 },
  { slug: 'visakhapatnam', name: 'Visakhapatnam', state: 'Andhra Pradesh', tier: 2 },
  { slug: 'surat', name: 'Surat', state: 'Gujarat', tier: 2 },
  { slug: 'vadodara', name: 'Vadodara', state: 'Gujarat', tier: 2 },
  { slug: 'bhopal', name: 'Bhopal', state: 'Madhya Pradesh', tier: 2 },
  { slug: 'mysuru', name: 'Mysuru', state: 'Karnataka', tier: 2 },
  { slug: 'mangaluru', name: 'Mangaluru', state: 'Karnataka', tier: 2 },
  { slug: 'dehradun', name: 'Dehradun', state: 'Uttarakhand', tier: 3 },
  { slug: 'patna', name: 'Patna', state: 'Bihar', tier: 3 },
  { slug: 'ranchi', name: 'Ranchi', state: 'Jharkhand', tier: 3 },
  { slug: 'guwahati', name: 'Guwahati', state: 'Assam', tier: 3 },
  { slug: 'goa', name: 'Goa', state: 'Goa', tier: 3 },
  { slug: 'vijayawada', name: 'Vijayawada', state: 'Andhra Pradesh', tier: 3 },
  { slug: 'nashik', name: 'Nashik', state: 'Maharashtra', tier: 3 },
  { slug: 'rajkot', name: 'Rajkot', state: 'Gujarat', tier: 3 },
  { slug: 'kanpur', name: 'Kanpur', state: 'Uttar Pradesh', tier: 3 },
  { slug: 'madurai', name: 'Madurai', state: 'Tamil Nadu', tier: 3 },
  { slug: 'varanasi', name: 'Varanasi', state: 'Uttar Pradesh', tier: 3 }
];

export default function CompanyDirectory({ cities = [], onRefreshMeta }) {
  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Auth & Personalize modal
  const { authFetch, isAuthenticated, openAuthModal } = useAuth();
  const {
    userLocation,
    sortByDistance,
    setSortByDistance,
    openLocationModal,
    maxDistanceKm,
    setMaxDistanceKm
  } = useLocation();
  const [personalizeCompany, setPersonalizeCompany] = useState(null);

  // Filters
  const [selectedCity, setSelectedCity] = useState('all');
  const [hiringFilter, setHiringFilter] = useState('all'); // 'all' | 'hiring' | 'no_vacancy'
  const [searchQuery, setSearchQuery] = useState('');
  const [techOnly, setTechOnly] = useState(true);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // Dual-Engine Map-Wise Discovery Scanner Modal State
  const [showDiscoveryModal, setShowDiscoveryModal] = useState(false);
  const [scannerEngine, setScannerEngine] = useState('google_places'); // 'google_places' | 'osm'
  const [discoveryCitySlug, setDiscoveryCitySlug] = useState('kolkata');
  const [scanRadius, setScanRadius] = useState(25000); // meters (25 km)
  const [customApiKey, setCustomApiKey] = useState('');
  const [showApiKeyInput, setShowApiKeyInput] = useState(false);
  const [forceRefresh, setForceRefresh] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [scanStatus, setScanStatus] = useState(null);
  const [copiedPreviewId, setCopiedPreviewId] = useState(null);
  const [selectedPreviewPlace, setSelectedPreviewPlace] = useState(null);
  const [placesViewMode, setPlacesViewMode] = useState('split'); // 'split' | 'list' | 'map'

  // ATS Detector State
  const [showAtsModal, setShowAtsModal] = useState(false);
  const [atsDetectUrl, setAtsDetectUrl] = useState('');
  const [atsDetectName, setAtsDetectName] = useState('');
  const [isDetectingAts, setIsDetectingAts] = useState(false);
  const [atsDetectResult, setAtsDetectResult] = useState(null);
  const [atsDetectError, setAtsDetectError] = useState(null);

  const handleDetectAts = async (e) => {
    if (e) e.preventDefault();
    if (!atsDetectUrl.trim()) return;
    setIsDetectingAts(true);
    setAtsDetectError(null);
    setAtsDetectResult(null);
    try {
      const res = await authFetch('/api/directory/detect-ats', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: atsDetectName.trim(), url: atsDetectUrl.trim() })
      });
      const data = await res.json();
      if (res.ok && data.success && data.result) {
        setAtsDetectResult(data.result);
      } else {
        setAtsDetectError(data.error || 'Failed to detect ATS for this domain.');
      }
    } catch (err) {
      setAtsDetectError(err.message || 'Detection failed');
    } finally {
      setIsDetectingAts(false);
    }
  };

  const handleCopyPreviewText = (text, id) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedPreviewId(id);
    setTimeout(() => setCopiedPreviewId(null), 1800);
  };

  const formatDomain = (rawUrl) => {
    if (!rawUrl) return 'Website';
    try {
      const withProto = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
      return new URL(withProto).hostname.replace(/^www\./, '');
    } catch {
      return String(rawUrl).replace(/^https?:\/\//i, '').replace(/^www\./, '').split('/')[0] || 'Website';
    }
  };

  const ensureHttp = (rawUrl) => {
    if (!rawUrl) return '#';
    return /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
  };

  const cleanPhoneDisplay = (rawPhone) => {
    if (!rawPhone) return '';
    return rawPhone.replace(/^[:\s-]+/, '').trim();
  };

  const cleanPhoneForTel = (rawPhone) => {
    if (!rawPhone) return '';
    return rawPhone.replace(/^[:\s-]+/, '').split(/[/,|]/)[0].replace(/Fax:.*/i, '').trim();
  };

  const groupedDirectoryCities = useMemo(() => {
    const tier1Slugs = ['bengaluru', 'hyderabad', 'pune', 'kolkata', 'mumbai', 'delhi-ncr', 'chennai', 'gurgaon', 'noida'];
    const tier1 = [];
    const others = [];
    let totalOffices = 0;

    (cities || []).forEach(c => {
      totalOffices += (c.officeCount || 0);
      if (tier1Slugs.includes(c.slug.toLowerCase())) {
        tier1.push(c);
      } else {
        others.push(c);
      }
    });

    tier1.sort((a, b) => (b.officeCount || 0) - (a.officeCount || 0) || a.name.localeCompare(b.name));
    others.sort((a, b) => (b.officeCount || 0) - (a.officeCount || 0) || a.name.localeCompare(b.name));

    return { tier1, others, totalOffices };
  }, [cities]);

  // Options for ClassyDropdown city pickers
  const directoryCityOptions = useMemo(() => {
    const list = [
      { value: 'all', label: `All Indian Cities (${groupedDirectoryCities.totalOffices} offices)` }
    ];
    if (groupedDirectoryCities.tier1.length > 0) {
      groupedDirectoryCities.tier1.forEach(c => {
        list.push({
          value: c.slug,
          label: `${c.name}${c.state ? `, ${c.state}` : ''} ${c.officeCount > 0 ? `(${c.officeCount} saved)` : '(Ready to scan)'}`,
          group: 'Major Indian Tech Hubs'
        });
      });
    }
    if (groupedDirectoryCities.others.length > 0) {
      groupedDirectoryCities.others.forEach(c => {
        list.push({
          value: c.slug,
          label: `${c.name}${c.state ? `, ${c.state}` : ''} ${c.officeCount > 0 ? `(${c.officeCount} saved)` : '(Ready to scan)'}`,
          group: 'Regional IT Clusters and Cities'
        });
      });
    }
    return list;
  }, [groupedDirectoryCities]);

  const scannerCityOptions = useMemo(() => {
    const list = [];
    [1, 2, 3].forEach(tier => {
      const hubs = AVAILABLE_INDIAN_HUBS.filter(h => (h.tier || 1) === tier);
      if (hubs.length === 0) return;
      const grpLabel = tier === 1 ? 'Tier 1 Tech Capitals' : (tier === 2 ? 'Tier 2 Tech Hubs and IT Corridors' : 'Tier 3 and Emerging Tech Centers');
      hubs.forEach(h => {
        const matched = cities.find(c => c.slug === h.slug);
        const count = matched?.officeCount || 0;
        list.push({
          value: h.slug,
          label: `${h.name}, ${h.state} ${count > 0 ? `(${count} saved in db)` : '(Ready to scan)'}`,
          group: grpLabel
        });
      });
    });
    return list;
  }, [cities]);

  // Add Company Modal State (Kept intact for future Admin dashboard)
  const [showAddModal, setShowAddModal] = useState(false);

  useModalScrollLock(showDiscoveryModal || showAddModal);
  const [addForm, setAddForm] = useState({
    name: '',
    website: '',
    city: 'kolkata',
    address: '',
    notes: '',
    contactEmail: '',
    contactPhone: ''
  });
  const [isAddingCompany, setIsAddingCompany] = useState(false);
  const [addError, setAddError] = useState(null);

  // Pagination
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  // Dynamic Aggregate Metrics (from real data)
  const [aggregateStats, setAggregateStats] = useState({
    total: 0,
    hiring: 0,
    offices: 0
  });
  const [scopedCounts, setScopedCounts] = useState({
    all: null,
    hiring: null,
    no_vacancy: null
  });

  // Fetch aggregate numbers from high-speed stats endpoint
  const fetchAggregateMetrics = async () => {
    try {
      const res = await fetch('/api/directory/stats');
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.stats) {
          setAggregateStats({
            total: data.stats.total || 0,
            hiring: data.stats.hiring || 0,
            offices: data.stats.offices || 0
          });
        }
      }
    } catch (err) {
      console.error('Failed to load directory stats:', err);
    }
  };

  const fetchAbortRef = React.useRef(null);

  const fetchCompanies = useCallback(async () => {
    if (fetchAbortRef.current) fetchAbortRef.current.abort();
    const controller = new AbortController();
    fetchAbortRef.current = controller;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (selectedCity !== 'all') params.append('city', selectedCity);
      if (hiringFilter !== 'all') params.append('hiring', hiringFilter);
      if (searchQuery.trim()) params.append('q', searchQuery.trim());
      if (techOnly) params.append('techOnly', 'true');
      if (userLocation && userLocation.lat != null && userLocation.lng != null) {
        params.append('userLat', String(userLocation.lat));
        params.append('userLng', String(userLocation.lng));
        if (sortByDistance) {
          params.append('sortBy', 'distance');
        }
        if (maxDistanceKm) {
          params.append('maxDistanceKm', String(maxDistanceKm));
        }
      }
      params.append('page', String(page));
      params.append('limit', '30');

      const res = await authFetch(`/api/directory/companies?${params.toString()}`, { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);

      const data = await res.json();
      if (controller.signal.aborted) return;
      if (data.success) {
        setCompanies(data.companies || []);
        setTotalCount(data.total || 0);
        setTotalPages(data.totalPages || 1);
        if (data.counts) {
          setScopedCounts(data.counts);
        }
      } else {
        throw new Error(data.error || 'Failed to fetch companies');
      }
    } catch (err) {
      if (err.name === 'AbortError' || controller.signal.aborted) return;
      setError(err.message);
      setCompanies([]);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [selectedCity, hiringFilter, searchQuery, techOnly, page, userLocation, sortByDistance, maxDistanceKm, authFetch]);

  useEffect(() => {
    fetchAggregateMetrics();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchCompanies();
    }, 200);
    return () => clearTimeout(timer);
  }, [fetchCompanies]);

  // Poll discovery status for either Google Places or OSM
  const pollDiscoveryStatus = useCallback((engine = scannerEngine) => {
    const endpoint = engine === 'google_places'
      ? '/api/directory/scan-google-places/status'
      : '/api/directory/discover-city/status';

    const interval = setInterval(async () => {
      try {
        const res = await fetch(endpoint);
        if (!res.ok) return;
        const data = await res.json();
        const activeState = engine === 'google_places' ? data.scanState : data.discoveryState;

        if (activeState) {
          setScanStatus(activeState);
          if (!activeState.isRunning) {
            clearInterval(interval);
            setIsScanning(false);
            fetchCompanies();
            fetchAggregateMetrics();
            if (onRefreshMeta) onRefreshMeta();
          }
        }
      } catch {
        clearInterval(interval);
        setIsScanning(false);
      }
    }, 2000);
    return () => clearInterval(interval);
  }, [scannerEngine, fetchCompanies, onRefreshMeta]);

  // Check if any scan is already running on mount
  useEffect(() => {
    async function checkActiveScan() {
      try {
        // Check Google Places status first
        const gRes = await fetch('/api/directory/scan-google-places/status');
        if (gRes.ok) {
          const gData = await gRes.json();
          if (gData.scanState?.isRunning) {
            setScannerEngine('google_places');
            setIsScanning(true);
            setDiscoveryCitySlug(gData.scanState.citySlug || 'kolkata');
            setScanStatus(gData.scanState);
            pollDiscoveryStatus('google_places');
            return;
          }
        }

        // Check OSM status
        const oRes = await fetch('/api/directory/discover-city/status');
        if (oRes.ok) {
          const oData = await oRes.json();
          if (oData.discoveryState?.isRunning) {
            setScannerEngine('osm');
            setIsScanning(true);
            setDiscoveryCitySlug(oData.discoveryState.citySlug || 'kolkata');
            setScanStatus(oData.discoveryState);
            pollDiscoveryStatus('osm');
          }
        }
      } catch {}
    }
    checkActiveScan();
  }, [pollDiscoveryStatus]);

  const handleStartScan = async () => {
    if (isScanning || !discoveryCitySlug) return;
    try {
      setIsScanning(true);
      setScanStatus({ isRunning: true, citySlug: discoveryCitySlug, error: null, lastSummary: null });

      if (scannerEngine === 'google_places') {
        const res = await authFetch('/api/directory/scan-google-places', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            citySlug: discoveryCitySlug,
            customApiKey: customApiKey.trim() || undefined,
            radius: scanRadius
          })
        });
        const data = await res.json();
        if (res.ok && data.success) {
          pollDiscoveryStatus('google_places');
        } else {
          setIsScanning(false);
          setScanStatus({ isRunning: false, error: data.error || data.message || 'Failed to start Google Places scan' });
        }
      } else {
        const res = await authFetch('/api/directory/discover-city', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ citySlug: discoveryCitySlug, forceRefresh })
        });
        const data = await res.json();
        if (res.ok && data.success) {
          pollDiscoveryStatus('osm');
        } else {
          setIsScanning(false);
          setScanStatus({ isRunning: false, error: data.error || data.message || 'Failed to start OSM scan' });
        }
      }
    } catch (err) {
      setIsScanning(false);
      setScanStatus({ isRunning: false, error: err.message });
    }
  };

  const handleOpenAddModal = (initialName = '') => {
    setAddForm({
      name: initialName,
      website: '',
      city: selectedCity !== 'all' ? selectedCity : 'kolkata',
      address: '',
      notes: '',
      contactEmail: '',
      contactPhone: ''
    });
    setAddError(null);
    setShowAddModal(true);
  };

  const handleSubmitAddCompany = async (e) => {
    e.preventDefault();
    if (!addForm.name.trim()) {
      setAddError('Company name is required');
      return;
    }

    try {
      setIsAddingCompany(true);
      setAddError(null);
      const res = await authFetch('/api/directory/companies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: addForm.name.trim(),
          website: addForm.website.trim(),
          city: addForm.city,
          address: addForm.address.trim(),
          notes: addForm.notes.trim(),
          category: 'Software & IT Services',
          contact: {
            emails: addForm.contactEmail.trim() ? [addForm.contactEmail.trim()] : [],
            phones: addForm.contactPhone.trim() ? [addForm.contactPhone.trim()] : []
          }
        })
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setShowAddModal(false);
        fetchCompanies();
        fetchAggregateMetrics();
        if (onRefreshMeta) onRefreshMeta();
      } else {
        setAddError(data.error || 'Failed to add company');
      }
    } catch (err) {
      setAddError(err.message);
    } finally {
      setIsAddingCompany(false);
    }
  };

  const handleCompanyUpdate = (id, updatedFields) => {
    setCompanies(prev =>
      prev.map(c => (c._id === id ? { ...c, ...updatedFields } : c))
    );
    // Refresh aggregate stats and app meta if follow-up changed
    if (updatedFields.followUpStatus) {
      fetchAggregateMetrics();
      if (onRefreshMeta) onRefreshMeta();
    }
  };

  const handleResetFilters = () => {
    setSelectedCity('all');
    setHiringFilter('all');
    setSearchQuery('');
    setTechOnly(true);
    setSortByDistance(false);
    setMaxDistanceKm(null);
    setPage(1);
  };

  const hasActiveFilters = selectedCity !== 'all' || hiringFilter !== 'all'
    || searchQuery.trim() !== '' || !techOnly
    || sortByDistance || maxDistanceKm != null;

  const selectedCityLabel = useMemo(() => {
    if (selectedCity === 'all') return '';
    return cities.find(c => c.slug === selectedCity)?.name
      || AVAILABLE_INDIAN_HUBS.find(h => h.slug === selectedCity)?.name
      || selectedCity;
  }, [selectedCity, cities]);

  const activeFilterChips = useMemo(() => {
    const chips = [];
    if (searchQuery.trim()) {
      chips.push({
        id: 'search',
        label: 'Search',
        value: `"${searchQuery.trim()}"`,
        onRemove: () => { setSearchQuery(''); setPage(1); }
      });
    }
    if (selectedCity !== 'all') {
      chips.push({
        id: 'city',
        label: 'City',
        value: selectedCityLabel,
        onRemove: () => { setSelectedCity('all'); setPage(1); }
      });
    }
    if (hiringFilter !== 'all') {
      chips.push({
        id: 'hiring',
        label: 'Status',
        value: hiringFilter === 'hiring' ? 'Hiring Now' : 'No Vacancies',
        onRemove: () => { setHiringFilter('all'); setPage(1); }
      });
    }
    if (!techOnly) {
      chips.push({
        id: 'techOnly',
        label: 'Scope',
        value: 'All Departments',
        onRemove: () => { setTechOnly(true); setPage(1); }
      });
    }
    if (maxDistanceKm != null && userLocation) {
      chips.push({
        id: 'radius',
        label: 'Radius',
        value: `Within ${maxDistanceKm} km`,
        onRemove: () => { setMaxDistanceKm(null); setPage(1); }
      });
    }
    if (sortByDistance && userLocation) {
      chips.push({
        id: 'sort',
        label: 'Sort',
        value: `Nearest to ${getShortLocationLabel(userLocation)}`,
        onRemove: () => { setSortByDistance(false); setPage(1); }
      });
    }
    return chips;
  }, [searchQuery, selectedCity, selectedCityLabel, hiringFilter, techOnly, maxDistanceKm, sortByDistance, userLocation, setMaxDistanceKm, setSortByDistance]);

  // Memoize and sort discovered preview places nearest-to-farthest if user location is set
  const sortedDiscoveredPreview = useMemo(() => {
    const list = scanStatus?.discoveredPreview;
    if (!list || !Array.isArray(list)) return [];
    if (userLocation && userLocation.lat != null && userLocation.lng != null) {
      return [...list].sort((a, b) => {
        const distA = calculateDistanceKm(userLocation.lat, userLocation.lng, a.lat, a.lng) ?? Infinity;
        const distB = calculateDistanceKm(userLocation.lat, userLocation.lng, b.lat, b.lng) ?? Infinity;
        return distA - distB;
      });
    }
    return list;
  }, [scanStatus?.discoveredPreview, userLocation]);

  return (
    <div className="directory-page-wrap">
      {/* 3 Refined Stat Cards */}
      <section className="directory-stats-ribbon" aria-label="Directory Overview">
        <div className="directory-stat-card">
          <div className="directory-stat-icon-wrap">
            <Building2 size={18} />
          </div>
          <div className="directory-stat-info">
            <span className="directory-stat-val">{Number(aggregateStats.total || totalCount || 0).toLocaleString()}</span>
            <span className="directory-stat-lbl">Companies</span>
          </div>
        </div>

        <div className="directory-stat-card is-hiring">
          <div className="directory-stat-icon-wrap">
            <CheckCircle2 size={18} />
          </div>
          <div className="directory-stat-info">
            <span className="directory-stat-val text-green">{Number(aggregateStats.hiring || 0).toLocaleString()}</span>
            <span className="directory-stat-lbl text-green">Hiring Now</span>
          </div>
        </div>

        <div className="directory-stat-card is-offices">
          <div className="directory-stat-icon-wrap">
            <MapPin size={18} />
          </div>
          <div className="directory-stat-info">
            <span className="directory-stat-val">{Number(aggregateStats.offices || totalCount || 0).toLocaleString()}</span>
            <span className="directory-stat-lbl">Verified Offices</span>
          </div>
        </div>
      </section>

      {/* Modern 2-Column Directory Layout: Sticky Sidebar + Main Content */}
      <div className="companies-discovery-layout">
        {/* Sticky Filter Sidebar */}
        <aside className={`companies-filter-sidebar ${mobileFiltersOpen ? 'is-mobile-open' : ''}`} aria-label="Company Filters">
          {/* Sidebar Header */}
          <div className="sidebar-filter-header">
            <div className="sidebar-filter-title">
              <SlidersHorizontal size={15} />
              <span>Filters</span>
              {hasActiveFilters && (
                <span className="sidebar-active-pill">Active</span>
              )}
            </div>
            <div className="sidebar-header-actions">
              {hasActiveFilters && (
                <button
                  type="button"
                  className="sidebar-reset-btn"
                  onClick={handleResetFilters}
                  title="Reset all filters to default"
                >
                  <RotateCcw size={11} />
                  <span>Reset</span>
                </button>
              )}
              <button
                type="button"
                className="sidebar-mobile-close"
                onClick={() => setMobileFiltersOpen(false)}
                aria-label="Close filters drawer"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <div className="sidebar-filter-body">
            {/* Search Input */}
            <div className="sidebar-filter-group">
              <label className="sidebar-group-label" htmlFor="directory-search-input">
                <Search size={12} />
                <span>Search Companies</span>
              </label>
              <div className="input-field-wrapper">
                <Search size={14} />
                <input
                  type="text"
                  id="directory-search-input"
                  className="custom-input"
                  placeholder="Name, category, or locality..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPage(1);
                  }}
                />
                {searchQuery && (
                  <button
                    type="button"
                    className="input-clear-icon-btn"
                    onClick={() => { setSearchQuery(''); setPage(1); }}
                    title="Clear search"
                    aria-label="Clear search"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            </div>

            {/* City Hub Filter */}
            <div className="sidebar-filter-group">
              <label className="sidebar-group-label">
                <MapPin size={12} />
                <span>City Hub</span>
              </label>
              <ClassyDropdown
                id="directory-city-select"
                value={selectedCity}
                onChange={(nextCity) => {
                  setSelectedCity(nextCity);
                  setPage(1);
                }}
                options={directoryCityOptions}
                placeholder={`All Indian Cities (${groupedDirectoryCities.totalOffices} offices)`}
                title="Filter Directory by City Hub"
                searchable={true}
                icon={<MapPin size={13} />}
              />
            </div>

            {/* Hiring Status */}
            <div className="sidebar-filter-group">
              <label className="sidebar-group-label">
                <Briefcase size={12} />
                <span>Hiring Status</span>
              </label>
              <div className="experience-sidebar-stack">
                <button
                  type="button"
                  className={`exp-sidebar-option ${hiringFilter === 'all' ? 'active' : ''}`}
                  onClick={() => { setHiringFilter('all'); setPage(1); }}
                >
                  <span>All Companies</span>
                  <span className="pill-badge" style={{ marginLeft: 'auto' }}>
                    {scopedCounts.all != null ? scopedCounts.all : aggregateStats.total}
                  </span>
                </button>
                <button
                  type="button"
                  className={`exp-sidebar-option ${hiringFilter === 'hiring' ? 'active' : ''}`}
                  onClick={() => { setHiringFilter('hiring'); setPage(1); }}
                >
                  <span className="dot dot-green" />
                  <span>Hiring Now</span>
                  <span className="pill-badge" style={{ marginLeft: 'auto' }}>
                    {scopedCounts.hiring != null ? scopedCounts.hiring : aggregateStats.hiring}
                  </span>
                </button>
                <button
                  type="button"
                  className={`exp-sidebar-option ${hiringFilter === 'no_vacancy' ? 'active' : ''}`}
                  onClick={() => { setHiringFilter('no_vacancy'); setPage(1); }}
                >
                  <span className="dot dot-gray" />
                  <span>No Vacancies</span>
                  <span className="pill-badge" style={{ marginLeft: 'auto' }}>
                    {scopedCounts.no_vacancy != null ? scopedCounts.no_vacancy : Math.max(0, aggregateStats.total - aggregateStats.hiring)}
                  </span>
                </button>
              </div>
            </div>

            {/* Distance Radius (shown when user location is set) */}
            {userLocation && (
              <div className="sidebar-filter-group">
                <label className="sidebar-group-label">
                  <Compass size={12} />
                  <span>Distance Radius</span>
                </label>
                <div className="radius-pills-grid">
                  {[null, 5, 15, 30, 50].map((km) => (
                    <button
                      key={km ?? 'any'}
                      type="button"
                      className={`radius-pill-btn ${maxDistanceKm === km ? 'active' : ''}`}
                      onClick={() => { setMaxDistanceKm(km); setPage(1); }}
                    >
                      {km == null ? 'Any' : `${km} km`}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Preferences: Tech Only */}
            <div className="sidebar-filter-group">
              <label className="sidebar-group-label">
                <SlidersHorizontal size={12} />
                <span>Preferences</span>
              </label>
              <label className={`sidebar-toggle-card ${techOnly ? 'active' : ''}`} htmlFor="tech-only-checkbox">
                <input
                  type="checkbox"
                  id="tech-only-checkbox"
                  checked={techOnly}
                  onChange={(e) => {
                    setTechOnly(e.target.checked);
                    setPage(1);
                  }}
                  className="native-checkbox-sr"
                />
                <div className="toggle-card-content">
                  <span className="toggle-card-title">Tech & Product Roles</span>
                  <span className="toggle-card-subtitle">Exclude non-tech departments</span>
                </div>
                <span className={`toggle-card-switch ${techOnly ? 'is-on' : ''}`}>
                  <span className="toggle-switch-thumb" />
                </span>
              </label>
            </div>

            {/* Tools & Discovery Action Cards */}
            <div className="sidebar-filter-group">
              <label className="sidebar-group-label">
                <Sparkles size={12} />
                <span>Tools & Discovery</span>
              </label>
              <div className="sidebar-tools-stack">
                {/* Dual-Engine Map-Wise Discovery Trigger */}
                <button
                  type="button"
                  className={`sidebar-tool-btn ${isScanning ? 'is-scanning-active' : ''}`}
                  onClick={() => {
                    if (selectedCity !== 'all') {
                      setDiscoveryCitySlug(selectedCity);
                    }
                    setShowDiscoveryModal(true);
                  }}
                  id="open-city-scanner-btn"
                >
                  <span className="sidebar-tool-icon">
                    {isScanning ? (
                      <span className="btn-spinner" style={{ width: '13px', height: '13px' }} />
                    ) : (
                      <Compass size={14} />
                    )}
                  </span>
                  <span className="sidebar-tool-text">
                    {isScanning
                      ? 'Scanning in Progress...'
                      : selectedCity !== 'all'
                      ? `Scan ${cities.find(c => c.slug === selectedCity)?.name || selectedCity}`
                      : 'Map-Wise Places'}
                  </span>
                </button>

                {/* Quick ATS Detector Trigger */}
                <button
                  type="button"
                  className="sidebar-tool-btn"
                  onClick={() => setShowAtsModal(true)}
                  title="Automatically detect and verify ATS provider for any company career portal"
                >
                  <span className="sidebar-tool-icon" style={{ color: 'var(--accent)' }}>
                    <Zap size={14} />
                  </span>
                  <span className="sidebar-tool-text">Detect ATS</span>
                </button>

                {/* Add Company Trigger */}
                <button
                  type="button"
                  className="sidebar-tool-btn"
                  onClick={() => {
                    if (!isAuthenticated) {
                      openAuthModal('Sign in to add a company to the verified directory.', 'login');
                      return;
                    }
                    handleOpenAddModal(searchQuery.trim());
                  }}
                  id="open-add-company-btn"
                >
                  <span className="sidebar-tool-icon">
                    <Plus size={14} />
                  </span>
                  <span className="sidebar-tool-text">Add Company</span>
                </button>
              </div>
            </div>
          </div>

          {/* Mobile drawer bottom bar */}
          <div className="sidebar-mobile-footer">
            <button
              type="button"
              className="sidebar-mobile-apply-btn"
              onClick={() => setMobileFiltersOpen(false)}
            >
              Show {companies.length} Companies
            </button>
          </div>
        </aside>

        {/* Mobile Backdrop */}
        {mobileFiltersOpen && (
          <div
            className="companies-filter-backdrop"
            onClick={() => setMobileFiltersOpen(false)}
            aria-hidden="true"
          />
        )}

        {/* Main Content Area */}
        <main className="companies-main-content">
          {/* Results Header */}
          <div className="results-header-row">
            <div className="results-header-left">
              <button
                type="button"
                className="mobile-filter-trigger-btn"
                onClick={() => setMobileFiltersOpen(true)}
                aria-label="Open filter sidebar"
              >
                <SlidersHorizontal size={13} />
                <span>Filters</span>
                {hasActiveFilters && (
                  <span className="mobile-filter-badge">Active</span>
                )}
              </button>
              <span className="results-count">
                Showing <strong>{companies.length}</strong> of <strong>{totalCount}</strong> companies
                {selectedCity !== 'all' ? ` in ${selectedCityLabel}` : ''}
              </span>
            </div>

            <div className="results-header-actions-cluster">
              <button
                type="button"
                className={`directory-proximity-btn ${sortByDistance && userLocation ? 'is-active' : ''}`}
                onClick={() => {
                  if (!userLocation) {
                    openLocationModal();
                  } else {
                    setSortByDistance(!sortByDistance);
                  }
                }}
                title={userLocation
                  ? (sortByDistance ? `Sorting by proximity to ${userLocation.label}. Click to switch to alphabetical` : `Click to sort nearest to ${userLocation.label}`)
                  : 'Set your location to see nearest companies first'}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                  <circle cx="12" cy="10" r="3" />
                </svg>
                <span className="proximity-btn-text">
                  {userLocation
                    ? (sortByDistance ? `Nearest: ${getShortLocationLabel(userLocation)}` : 'Sort by Distance')
                    : 'Nearest to Me'}
                </span>
                {userLocation && (
                  <span
                    className="proximity-btn-change"
                    onClick={(e) => {
                      e.stopPropagation();
                      openLocationModal();
                    }}
                    title="Change your active location"
                  >
                    Change
                  </span>
                )}
              </button>

              {hasActiveFilters && (
                <button className="reset-filters-inline-btn" onClick={handleResetFilters}>
                  Reset Filters
                </button>
              )}
            </div>
          </div>

          {/* Active Filter Chips Bar */}
          {activeFilterChips.length > 0 && (
            <div className="active-filters-bar" role="region" aria-label="Active company filters">
              <div className="active-filters-list">
                {activeFilterChips.map((chip) => (
                  <span key={chip.id} className="active-filter-chip">
                    <span className="chip-label">{chip.label}:</span>
                    <span className="chip-value">{chip.value}</span>
                    <button
                      type="button"
                      className="chip-remove-btn"
                      onClick={chip.onRemove}
                      aria-label={`Remove ${chip.label} filter`}
                    >
                      <X size={11} />
                    </button>
                  </span>
                ))}
              </div>
              <button type="button" className="active-filters-clear-btn" onClick={handleResetFilters}>
                Clear All
              </button>
            </div>
          )}

          {/* Content Area */}
          {loading ? (
            <div className="loading-state">
              <div className="spinner"></div>
              <p>Loading company directory...</p>
            </div>
          ) : error ? (
            <div className="error-banner">
              <span>{error}</span>
              <button className="retry-btn" onClick={fetchCompanies}>Retry</button>
            </div>
          ) : companies.length === 0 ? (
            <div className="empty-state">
              <h3>{searchQuery ? `No companies matched "${searchQuery}"` : 'No companies matched your filters'}</h3>
              <p>
                Try resetting your search query, city, or hiring status filter.
              </p>
              <div className="empty-state-actions">
                <button className="reset-filters-btn" onClick={handleResetFilters}>
                  Reset Filters
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="companies-grid">
                {companies.map((comp) => (
                  <CompanyCard
                    key={comp._id}
                    company={comp}
                    onUpdate={handleCompanyUpdate}
                    onPersonalize={setPersonalizeCompany}
                  />
                ))}
              </div>

              {/* Pagination Controls */}
              {totalPages > 1 && (
                <div className="pagination-container">
                  <span className="page-indicator">
                    Page {page} of {totalPages}
                  </span>
                  <div className="page-controls">
                    <button
                      className="page-btn"
                      disabled={page <= 1}
                      onClick={() => setPage(p => Math.max(1, p - 1))}
                    >
                      Previous
                    </button>
                    <button
                      className="page-btn"
                      disabled={page >= totalPages}
                      onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* Dual-Engine Map-Wise Discovery Modal */}
      {showDiscoveryModal && (
        <div className="modal-backdrop" onClick={() => !isScanning && setShowDiscoveryModal(false)}>
          <div className={`discovery-modal-card discovery-scanner-modal-card ${isScanning ? 'is-scanning-mode' : ''} ${scanStatus?.lastSummary ? 'has-results' : ''}`} onClick={(e) => e.stopPropagation()}>
            <div className="discovery-modal-header">
              <div className="discovery-header-top-row">
                <div className="discovery-modal-badge">
                  <span className="live-pulse-dot" />
                  <span>
                    {isScanning
                      ? 'Live Radar Scan Active'
                      : scanStatus?.lastSummary
                      ? 'Scan Completed'
                      : scannerEngine === 'google_places'
                      ? 'Google Places Radar'
                      : 'OpenStreetMap Engine'}
                  </span>
                </div>
                <button
                  type="button"
                  className="modal-close-btn"
                  onClick={() => setShowDiscoveryModal(false)}
                  aria-label="Close modal"
                  title="Close scanner (scan continues in background)"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              </div>
              <div className="discovery-modal-title-group">
                <h3 className="discovery-modal-title">
                  {isScanning
                    ? `Scanning ${AVAILABLE_INDIAN_HUBS.find(h => h.slug === discoveryCitySlug)?.name || discoveryCitySlug}...`
                    : scanStatus?.lastSummary
                    ? `Discovery Results: ${scanStatus.lastSummary.city}`
                    : scannerEngine === 'google_places'
                    ? 'Startup & Tech Office Scanner'
                    : 'City Startup & Office Discovery'}
                </h3>
                <p className="discovery-modal-subtitle">
                  {isScanning
                    ? `Sweeping coordinates across ${AVAILABLE_INDIAN_HUBS.find(h => h.slug === discoveryCitySlug)?.name || discoveryCitySlug} to discover verified tech companies and offices.`
                    : scanStatus?.lastSummary
                    ? `Successfully synchronized places for ${scanStatus.lastSummary.city}. You can review coordinates on the map or explore the full company directory.`
                    : scannerEngine === 'google_places'
                    ? 'Discovers verified software companies, IT consultancies, dev agencies, and local tech hubs via Google Places coordinates.'
                    : 'Extracts physical IT campuses, registered tech offices & co-working spaces directly from OpenStreetMap.'}
                </p>
              </div>
            </div>

            <div className="discovery-modal-body">
              {/* STATE 1: Live Scanning View (Dedicated, Focused & Rotating Radar Scope) */}
              {isScanning ? (
                <div className="discovery-scanning-box is-active-scan-screen">
                  <div className="scanning-active-pill">
                    <span className="live-pulse-dot" />
                    <span>
                      Live Radar Sweep:{' '}
                      <strong>
                        {AVAILABLE_INDIAN_HUBS.find(h => h.slug === discoveryCitySlug)?.name || discoveryCitySlug}
                      </strong>
                      {scannerEngine === 'google_places'
                        ? ` • ${scanRadius / 1000} km Radius`
                        : ' • OpenStreetMap Hub'}
                    </span>
                  </div>

                  {/* High-Tech 360-Degree Rotating Radar Scope Visual */}
                  <div className="scanner-radar-visual">
                    <div className="radar-grid-scope" />
                    <div className="radar-rotating-beam" />
                    <div className="radar-blip blip-1" />
                    <div className="radar-blip blip-2" />
                    <div className="radar-blip blip-3" />
                    <div className="radar-sweep-ring ring-1" />
                    <div className="radar-sweep-ring ring-2" />
                    <div className="radar-sweep-ring ring-3" />
                    <div className="radar-center-beacon">
                      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z" />
                        <circle cx="12" cy="9" r="2.5" />
                      </svg>
                    </div>
                  </div>

                  <div className="scanner-status-text">
                    {scanStatus?.progress || `Scanning ${AVAILABLE_INDIAN_HUBS.find(h => h.slug === discoveryCitySlug)?.name || discoveryCitySlug} for tech offices...`}
                  </div>

                  <p className="scanner-subtext">
                    JobRadar is actively sweeping Google Places and map coordinates to discover tech companies, office locations, and contact channels.
                  </p>

                  <div className="scanner-steps-list">
                    <div className="scanner-step active">
                      <span className="step-dot" />
                      <span>
                        {scannerEngine === 'google_places'
                          ? `Querying Google Places coordinates in ${AVAILABLE_INDIAN_HUBS.find(h => h.slug === discoveryCitySlug)?.name || discoveryCitySlug}`
                          : 'Querying physical IT offices & tech campuses'}
                      </span>
                    </div>
                    <div className="scanner-step active">
                      <span className="step-dot" />
                      <span>Extracting verified addresses, phone numbers, and websites</span>
                    </div>
                    <div className="scanner-step active">
                      <span className="step-dot" />
                      <span>Deduplicating entries against MongoDB Atlas database</span>
                    </div>
                  </div>
                </div>
              ) : scanStatus?.lastSummary ? (
                /* STATE 2: Scan Results Summary & Discovered Places Preview */
                <div className="discovery-results-card">
                  <div className="results-header">
                    <h4>Scan Completed for {scanStatus.lastSummary.city}</h4>
                    <button
                      type="button"
                      className="btn-rescan-trigger"
                      onClick={() => setScanStatus(null)}
                      title="Configure and run a new scan or change city"
                    >
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="1 4 1 10 7 10" />
                        <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
                      </svg>
                      <span>New Scan / Change City</span>
                    </button>
                  </div>
                  <div className="results-grid">
                    <div className="result-metric">
                      <span className="metric-val text-green">+{scanStatus.lastSummary.createdCompanies}</span>
                      <span className="metric-lbl">New Companies</span>
                    </div>
                    <div className="result-metric">
                      <span className="metric-val text-blue">+{scanStatus.lastSummary.createdOffices}</span>
                      <span className="metric-lbl">Offices Added</span>
                    </div>
                    <div className="result-metric">
                      <span className="metric-val">{scanStatus.lastSummary.skippedDuplicates}</span>
                      <span className="metric-lbl">Duplicates Kept</span>
                    </div>
                    <div className="result-metric">
                      <span className="metric-val">
                        {scanStatus.lastSummary.totalDiscovered ?? scanStatus.lastSummary.elementsCount ?? 0}
                      </span>
                      <span className="metric-lbl">Places Found</span>
                    </div>
                  </div>

                  {/* Discovered Places Preview List & Interactive Map View */}
                  {Array.isArray(scanStatus?.discoveredPreview) && scanStatus.discoveredPreview.length > 0 && (
                    <div className={`places-preview-container mode-${placesViewMode}`}>
                      <div className="places-preview-header">
                        <div className="places-preview-title-wrap">
                          <span className="places-preview-title">Discovered Places Preview</span>
                          <span className="places-preview-badge">{scanStatus.discoveredPreview.length} places</span>
                        </div>

                        {/* Interactive View Switcher: Split vs List vs Map */}
                        <div className="scanner-view-toggle">
                          <button
                            type="button"
                            className={`scanner-toggle-btn ${placesViewMode === 'split' ? 'active' : ''}`}
                            onClick={() => setPlacesViewMode('split')}
                            title="Split View: Places list and interactive map side-by-side"
                          >
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <rect x="3" y="3" width="8" height="18" rx="1" />
                              <rect x="13" y="3" width="8" height="18" rx="1" />
                            </svg>
                            <span>Split</span>
                          </button>
                          <button
                            type="button"
                            className={`scanner-toggle-btn ${placesViewMode === 'list' ? 'active' : ''}`}
                            onClick={() => setPlacesViewMode('list')}
                            title="Places list only"
                          >
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <line x1="8" y1="6" x2="21" y2="6" />
                              <line x1="8" y1="12" x2="21" y2="12" />
                              <line x1="8" y1="18" x2="21" y2="18" />
                              <line x1="3" y1="6" x2="3.01" y2="6" />
                              <line x1="3" y1="12" x2="3.01" y2="12" />
                              <line x1="3" y1="18" x2="3.01" y2="18" />
                            </svg>
                            <span>List</span>
                          </button>
                          <button
                            type="button"
                            className={`scanner-toggle-btn ${placesViewMode === 'map' ? 'active' : ''}`}
                            onClick={() => setPlacesViewMode('map')}
                            title="Full Interactive Map view only"
                          >
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6" />
                              <line x1="8" y1="2" x2="8" y2="18" />
                              <line x1="16" y1="6" x2="16" y2="22" />
                            </svg>
                            <span>Map</span>
                          </button>
                        </div>
                      </div>

                      <div className="places-preview-body-layout">
                        {/* Scrollable Places Cards Panel */}
                        {placesViewMode !== 'map' && (
                          <div className={`places-preview-scroll ${placesViewMode === 'split' ? 'is-split' : 'is-full'}`}>
                            {sortedDiscoveredPreview.map((place, idx) => {
                              const cleanPhone = cleanPhoneDisplay(place.phone);
                              const telPhone = cleanPhoneForTel(place.phone);
                              const isPinpointed = selectedPreviewPlace?.name === place.name;
                              const previewDist = (userLocation && place.lat != null && place.lng != null)
                                ? calculateDistanceKm(userLocation.lat, userLocation.lng, place.lat, place.lng)
                                : null;

                              const placeDirectionsUrl = (place.lat != null && place.lng != null)
                                ? `https://www.google.com/maps/dir/?api=1&destination=${place.lat},${place.lng}`
                                : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${place.name}, ${place.address || place.locality || ''}`)}`;

                              return (
                                <div key={idx} className={`place-preview-card ${isPinpointed ? 'is-pinpointed' : ''}`}>
                                  <div className="place-card-top-row">
                                    <h5
                                      className="place-card-name clickable-name"
                                      title="Click to pinpoint on interactive map"
                                      onClick={() => {
                                        setSelectedPreviewPlace(place);
                                        if (placesViewMode === 'list') setPlacesViewMode('split');
                                      }}
                                    >
                                      {place.name}
                                    </h5>
                                    {place.rating && (
                                      <div className="place-card-rating" title={`Google rating: ${place.rating} (${place.reviewsCount || 0} reviews)`}>
                                        <span className="rating-num">Rating: {place.rating}</span>
                                        {place.reviewsCount ? <span className="rating-count">({place.reviewsCount})</span> : null}
                                      </div>
                                    )}
                                  </div>

                                  <div style={{ display: 'flex', gap: '6px', margin: '4px 0 6px 0', flexWrap: 'wrap', alignItems: 'center' }}>
                                    {previewDist != null && (
                                      <span
                                        className="place-distance-tag"
                                        title={`Approximately ${previewDist} km from your set location`}
                                      >
                                        {formatDistance(previewDist)}
                                      </span>
                                    )}
                                    {place.category && (
                                      <span style={{ fontSize: '11px', padding: '1px 7px', borderRadius: '10px', background: 'rgba(59, 130, 246, 0.1)', color: 'var(--primary)', fontWeight: 600 }}>
                                        {place.category}
                                      </span>
                                    )}
                                    {place.isTech && (
                                      <span style={{ fontSize: '11px', padding: '1px 7px', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.12)', color: '#059669', fontWeight: 600 }}>
                                        Verified Tech
                                      </span>
                                    )}
                                  </div>

                                  {place.address && (
                                    <div
                                      className="place-card-address clickable-address"
                                      title="Click to view and pinpoint on interactive map right here"
                                      onClick={() => {
                                        setSelectedPreviewPlace(place);
                                        if (placesViewMode === 'list') setPlacesViewMode('split');
                                      }}
                                    >
                                      <svg className="place-pin-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                                        <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                                        <circle cx="12" cy="10" r="3" />
                                      </svg>
                                      <span className="address-text">{place.address}</span>
                                    </div>
                                  )}

                                  <div className="place-card-actions">
                                    {cleanPhone && (
                                      <div className="place-action-pill phone-action-pill" title={cleanPhone}>
                                        <svg className="action-pill-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                                          <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72 12.84 12.84 0 00.7 2.81 2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45 12.84 12.84 0 002.81.7A2 2 0 0122 16.92z" />
                                        </svg>
                                        <a href={`tel:${telPhone}`} className="action-pill-link">
                                          {cleanPhone}
                                        </a>
                                        <button
                                          type="button"
                                          className={`pill-copy-icon-btn ${copiedPreviewId === `ph-${idx}` ? 'is-copied' : ''}`}
                                          onClick={() => handleCopyPreviewText(cleanPhone, `ph-${idx}`)}
                                          title={copiedPreviewId === `ph-${idx}` ? 'Copied phone!' : 'Copy phone'}
                                          aria-label="Copy phone"
                                        >
                                          {copiedPreviewId === `ph-${idx}` ? (
                                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                              <polyline points="20 6 9 17 4 12" />
                                            </svg>
                                          ) : (
                                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                              <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                                              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                                            </svg>
                                          )}
                                        </button>
                                      </div>
                                    )}

                                    {place.website && (
                                      <div className="place-action-pill web-action-pill">
                                        <svg className="action-pill-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                                          <circle cx="12" cy="12" r="10" />
                                          <line x1="2" y1="12" x2="22" y2="12" />
                                          <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
                                        </svg>
                                        <a
                                          href={ensureHttp(place.website)}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="action-pill-link"
                                          title={`Visit ${place.website}`}
                                        >
                                          {formatDomain(place.website)}
                                        </a>
                                        <button
                                          type="button"
                                          className={`pill-copy-icon-btn ${copiedPreviewId === `web-${idx}` ? 'is-copied' : ''}`}
                                          onClick={() => handleCopyPreviewText(ensureHttp(place.website), `web-${idx}`)}
                                          title={copiedPreviewId === `web-${idx}` ? 'Copied website!' : 'Copy website'}
                                          aria-label="Copy website"
                                        >
                                          {copiedPreviewId === `web-${idx}` ? (
                                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                              <polyline points="20 6 9 17 4 12" />
                                            </svg>
                                          ) : (
                                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                              <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                                              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                                            </svg>
                                          )}
                                        </button>
                                      </div>
                                    )}

                                    {/* View Map: Opens interactive map right here in-place */}
                                    <button
                                      type="button"
                                      className={`place-action-pill map-action-pill ${isPinpointed ? 'is-selected' : ''}`}
                                      onClick={() => {
                                        setSelectedPreviewPlace(place);
                                        const isMobile = typeof window !== 'undefined' && window.innerWidth <= 860;
                                        if (isMobile) {
                                          setPlacesViewMode('map');
                                        } else {
                                          if (placesViewMode === 'list') setPlacesViewMode('split');
                                          setTimeout(() => {
                                            const mapEl = document.querySelector('.places-map-pane');
                                            if (mapEl) mapEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                                          }, 60);
                                        }
                                      }}
                                      title="Open map right here and pinpoint this office"
                                    >
                                      <svg className="action-pill-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                                        <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                                        <circle cx="12" cy="10" r="3" />
                                      </svg>
                                      <span className="action-pill-link">View Map</span>
                                    </button>

                                    {/* Directions: Redirects to Google Maps navigation route */}
                                    <a
                                      href={placeDirectionsUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="place-action-pill directions-action-pill"
                                      title="Redirect to Google Maps for turn-by-turn route navigation"
                                    >
                                      <svg className="action-pill-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                                        <polygon points="3 11 22 2 13 21 11 13 3 11" />
                                      </svg>
                                      <span className="action-pill-link">Directions</span>
                                    </a>

                                    <a
                                      href={place.searchUrl || `https://www.google.com/search?q=${encodeURIComponent(place.name + ' ' + (place.locality || selectedCity?.name || 'India') + ' contact phone website official')}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="place-action-pill search-action-pill"
                                      title="Search Google for verified office website and contact phone"
                                    >
                                      <svg className="action-pill-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                                        <circle cx="11" cy="11" r="8" />
                                        <line x1="21" y1="21" x2="16.65" y2="16.65" />
                                      </svg>
                                      <span className="action-pill-link">Search Info</span>
                                    </a>

                                    <a
                                      href={place.linkedinUrl || `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(place.name + ' hr recruiter talent acquisition')}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="place-action-pill linkedin-action-pill"
                                      title="Find talent acquisition and HR recruiters at this company on LinkedIn"
                                    >
                                      <svg className="action-pill-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                                        <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" />
                                        <rect x="2" y="9" width="4" height="12" />
                                        <circle cx="4" cy="4" r="2" />
                                      </svg>
                                      <span className="action-pill-link">Find HR</span>
                                    </a>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* Right Side: Interactive Leaflet Map right inside the modal */}
                        {placesViewMode !== 'list' && (
                          <div className={`places-map-pane ${placesViewMode === 'map' ? 'is-full' : 'is-split'}`}>
                            <DiscoveredPlacesMap
                              places={sortedDiscoveredPreview}
                              selectedPlace={selectedPreviewPlace}
                              onSelectPlace={(place) => setSelectedPreviewPlace(place)}
                              cityName={scanStatus.lastSummary?.city || discoveryCitySlug}
                              citySlug={discoveryCitySlug}
                              centerCoords={scanStatus.lastSummary?.center}
                              userLocation={userLocation}
                              onBackToList={() => setPlacesViewMode('list')}
                              viewMode={placesViewMode}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* STATE 3: Setup Configuration Form */
                <>
                  {scanStatus?.error && (
                    <div className="discovery-error-box">
                      <span>{scanStatus.error}</span>
                    </div>
                  )}

                  {/* 2-Column Responsive Config Grid for Discovery Engine & Target City */}
                  <div className="discovery-config-grid">
                    {/* Engine Switcher Tabs */}
                    <div className="discovery-form-group">
                      <label className="discovery-label">Discovery Engine</label>
                      <div className="engine-tabs">
                        <button
                          type="button"
                          className={`engine-tab-btn ${scannerEngine === 'google_places' ? 'active' : ''}`}
                          onClick={() => {
                            if (!isScanning) {
                              setScannerEngine('google_places');
                              setScanStatus(null);
                            }
                          }}
                          disabled={isScanning}
                        >
                          <div className="engine-tab-title-wrap">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z" />
                              <circle cx="12" cy="9" r="2.5" />
                            </svg>
                            <span>Google Places</span>
                          </div>
                          <span className="tab-badge">Map-Wise</span>
                        </button>
                        <button
                          type="button"
                          className={`engine-tab-btn ${scannerEngine === 'osm' ? 'active' : ''}`}
                          onClick={() => {
                            if (!isScanning) {
                              setScannerEngine('osm');
                              setScanStatus(null);
                            }
                          }}
                          disabled={isScanning}
                        >
                          <div className="engine-tab-title-wrap">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <circle cx="12" cy="12" r="10" />
                              <line x1="2" y1="12" x2="22" y2="12" />
                              <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
                            </svg>
                            <span>OpenStreetMap</span>
                          </div>
                          <span className="tab-badge free">Free OSM</span>
                        </button>
                      </div>
                    </div>

                    {/* City Selector */}
                    <div className="discovery-form-group">
                      <label className="discovery-label" htmlFor="scanner-city-select">
                        Target City Hub
                      </label>
                      <ClassyDropdown
                        id="scanner-city-select"
                        value={discoveryCitySlug}
                        onChange={(nextCity) => {
                          setDiscoveryCitySlug(nextCity);
                          setScanStatus(null);
                        }}
                        options={scannerCityOptions}
                        placeholder="Select City to Scan"
                        title="Target City Hub"
                        searchable={true}
                        disabled={isScanning}
                        icon={
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z" /><circle cx="12" cy="9" r="2.5" /></svg>
                        }
                      />
                    </div>
                  </div>

                  {/* Engine Specific Options */}
                  {scannerEngine === 'google_places' ? (
                    <>
                      {/* Map Search Radius */}
                      <div className="discovery-form-group">
                        <label className="discovery-label">Search Radius (from city center)</label>
                        <div className="radius-selector-row">
                          <button
                            type="button"
                            className={`radius-btn ${scanRadius === 15000 ? 'active' : ''}`}
                            onClick={() => setScanRadius(15000)}
                            disabled={isScanning}
                          >
                            <span className="radius-val">15 km</span>
                            <span className="radius-lbl">Core City</span>
                          </button>
                          <button
                            type="button"
                            className={`radius-btn ${scanRadius === 25000 ? 'active' : ''}`}
                            onClick={() => setScanRadius(25000)}
                            disabled={isScanning}
                          >
                            <span className="radius-val">25 km</span>
                            <span className="radius-lbl">IT Corridors</span>
                          </button>
                          <button
                            type="button"
                            className={`radius-btn ${scanRadius === 50000 ? 'active' : ''}`}
                            onClick={() => setScanRadius(50000)}
                            disabled={isScanning}
                          >
                            <span className="radius-val">50 km</span>
                            <span className="radius-lbl">Greater Metro</span>
                          </button>
                        </div>
                      </div>

                      {/* Unified Scope Card */}
                      <div className="discovery-scope-card">
                        <div className="scope-row">
                          <div className="scope-icon-wrap info">
                            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                              <circle cx="12" cy="12" r="10" />
                              <line x1="12" y1="16" x2="12" y2="12" />
                              <line x1="12" y1="8" x2="12.01" y2="8" />
                            </svg>
                          </div>
                          <div className="scope-text-wrap">
                            Scanning map radius in{' '}
                            <strong>{AVAILABLE_INDIAN_HUBS.find(h => h.slug === discoveryCitySlug)?.name || discoveryCitySlug}</strong>{' '}
                            for software agencies, IT consultancies, app developers & tech startups.
                          </div>
                        </div>
                      </div>

                      {/* Optional Custom Google API Key Accordion */}
                      <div className="api-key-accordion-section">
                        <button
                          type="button"
                          className={`api-key-accordion-toggle ${showApiKeyInput ? 'is-expanded' : ''}`}
                          onClick={() => setShowApiKeyInput(!showApiKeyInput)}
                        >
                          <div className="api-key-toggle-left">
                            <svg className="api-key-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M21 2l-2 2m-1.5 1.5L16 7l-1.5-1.5-4 4 1.5 1.5L9 14l-1.5-1.5-4 4A3 3 0 1 0 7.8 20.8l4-4 1.5 1.5 3-3-1.5-1.5 1.5-1.5 2-2z" />
                            </svg>
                            <span>Have a Google Places API Key?</span>
                            <span className="api-key-optional-tag">Optional</span>
                          </div>
                          <svg
                            className={`accordion-chevron ${showApiKeyInput ? 'is-open' : ''}`}
                            width="13"
                            height="13"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <polyline points="6 9 12 15 18 9" />
                          </svg>
                        </button>
                        {showApiKeyInput && (
                          <div className="api-key-input-box">
                            <label className="discovery-label" htmlFor="custom-api-key-input">Custom API Key</label>
                            <input
                              id="custom-api-key-input"
                              type="password"
                              className="discovery-input"
                              placeholder="AIzaSy... (leave blank to use system key / free local engine)"
                              value={customApiKey}
                              onChange={(e) => setCustomApiKey(e.target.value)}
                              disabled={isScanning}
                            />
                            <span className="api-key-hint">
                              Optional. If blank, JobRadar uses system settings or intelligent high-density local business scanning without requiring Google billing.
                            </span>
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      {/* City Coverage Info Pill for OSM */}
                      <div className="discovery-scope-card">
                        <div className="scope-row">
                          <div className="scope-icon-wrap info">
                            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                              <circle cx="12" cy="12" r="10" />
                              <line x1="12" y1="16" x2="12" y2="12" />
                              <line x1="12" y1="8" x2="12.01" y2="8" />
                            </svg>
                          </div>
                          <div className="scope-text-wrap">
                            Targeting registered IT offices & software tech corridors in{' '}
                            <strong>{AVAILABLE_INDIAN_HUBS.find(h => h.slug === discoveryCitySlug)?.name || discoveryCitySlug}</strong> via OpenStreetMap.
                          </div>
                        </div>
                      </div>

                      {/* Advanced Options for OSM */}
                      <div className="discovery-options-row" style={{ marginTop: '6px' }}>
                        <label className="discovery-checkbox-label">
                          <input
                            type="checkbox"
                            checked={forceRefresh}
                            onChange={(e) => setForceRefresh(e.target.checked)}
                            disabled={isScanning}
                          />
                          <span>Force fresh scan (bypass 24-hour cache)</span>
                        </label>
                      </div>
                    </>
                  )}

                  {/* Initial Ready-to-Scan Radar Briefing Card */}
                  <div className="discovery-prescan-card">
                    <div className="prescan-left">
                      <div className="prescan-hub-badge">
                        <span className="prescan-pulse-dot" />
                        <span>
                          {AVAILABLE_INDIAN_HUBS.find(h => h.slug === discoveryCitySlug)?.tier
                            ? `Tier ${AVAILABLE_INDIAN_HUBS.find(h => h.slug === discoveryCitySlug)?.tier} Hub`
                            : 'Tech Hub'}
                        </span>
                      </div>
                      <h4 className="prescan-title">
                        Ready to scan {AVAILABLE_INDIAN_HUBS.find(h => h.slug === discoveryCitySlug)?.name || discoveryCitySlug}
                      </h4>
                      <p className="prescan-desc">
                        {scannerEngine === 'google_places'
                          ? `Radar will query Google Places across a ${scanRadius / 1000} km radius from ${AVAILABLE_INDIAN_HUBS.find(h => h.slug === discoveryCitySlug)?.name || discoveryCitySlug}'s IT corridors. Discovered companies and physical office coordinates will appear side-by-side on an interactive map preview.`
                          : `Overpass API will extract physical IT campuses, registered tech offices & software co-working spaces directly from OpenStreetMap.`}
                      </p>
                    </div>
                    <div className="prescan-metrics-col">
                      <div className="prescan-metric-item">
                        <span className="prescan-metric-val">
                          {cities.find(c => c.slug === discoveryCitySlug)?.officeCount || 0}
                        </span>
                        <span className="prescan-metric-lbl">Offices in DB</span>
                      </div>
                      <div className="prescan-metric-item">
                        <span className="prescan-metric-val">
                          {scannerEngine === 'google_places' ? `${scanRadius / 1000} km` : 'Full Hub'}
                        </span>
                        <span className="prescan-metric-lbl">Radar Radius</span>
                      </div>
                      <div className="prescan-metric-item">
                        <span className="prescan-metric-val">Live Map</span>
                        <span className="prescan-metric-lbl">Interactive Pinpoint</span>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="discovery-modal-footer">
              <button
                type="button"
                className="btn-modal-secondary"
                onClick={() => setShowDiscoveryModal(false)}
              >
                {isScanning ? 'Run in Background' : 'Close'}
              </button>

              {!isScanning && scanStatus?.lastSummary ? (
                <button
                  type="button"
                  className="btn-modal-primary"
                  onClick={() => {
                    setSelectedCity(discoveryCitySlug);
                    setPage(1);
                    setShowDiscoveryModal(false);
                  }}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                  <span>View {scanStatus.lastSummary.city} Companies</span>
                </button>
              ) : isScanning ? (
                <button
                  type="button"
                  className="btn-modal-primary is-scanning-state"
                  disabled
                >
                  <span className="btn-spinner" />
                  <span>Scanning in background...</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-modal-primary"
                  onClick={handleStartScan}
                  disabled={isScanning}
                  id="start-places-scan-btn"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="11" cy="11" r="8" />
                    <line x1="21" y1="21" x2="16.65" y2="16.65" />
                  </svg>
                  <span>
                    {scannerEngine === 'google_places'
                      ? `Start Radar Scan (${scanRadius / 1000} km)`
                      : 'Start OpenStreetMap Scan'}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add Company Modal */}
      {showAddModal && (
        <div className="modal-backdrop" onClick={() => !isAddingCompany && setShowAddModal(false)}>
          <div className="discovery-modal-card add-company-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="discovery-modal-header">
              <div className="discovery-header-top-row">
                <div className="discovery-modal-badge">
                  <Plus size={12} />
                  <span>Manual & Google Import</span>
                </div>
                {!isAddingCompany && (
                  <button
                    type="button"
                    className="modal-close-btn"
                    onClick={() => setShowAddModal(false)}
                    aria-label="Close modal"
                  >
                    <X size={15} />
                  </button>
                )}
              </div>
              <div className="discovery-modal-title-group">
                <h3 className="discovery-modal-title">Add Company to Directory</h3>
                <p className="discovery-modal-subtitle">
                  Add local startups or companies found on Google directly to your directory and outreach pipeline.
                </p>
              </div>
            </div>

            <form onSubmit={handleSubmitAddCompany}>
              <div className="discovery-modal-body">
                {addError && (
                  <div className="discovery-error-box">
                    <span>{addError}</span>
                  </div>
                )}

                <div className="discovery-form-group">
                  <label className="discovery-label" htmlFor="add-company-name">Company Name *</label>
                  <input
                    id="add-company-name"
                    type="text"
                    className="discovery-input"
                    placeholder="e.g. Riz Software Consultancy"
                    value={addForm.name}
                    onChange={(e) => setAddForm({ ...addForm, name: e.target.value })}
                    required
                  />
                </div>

                <div className="discovery-form-row">
                  <div className="discovery-form-group flex-1">
                    <label className="discovery-label" htmlFor="add-company-website">Website URL</label>
                    <input
                      id="add-company-website"
                      type="url"
                      className="discovery-input"
                      placeholder="https://rizsoftware.com"
                      value={addForm.website}
                      onChange={(e) => setAddForm({ ...addForm, website: e.target.value })}
                    />
                  </div>

                  <div className="discovery-form-group flex-1">
                    <label className="discovery-label" htmlFor="add-company-city">City *</label>
                    <select
                      id="add-company-city"
                      className="discovery-city-select"
                      value={addForm.city}
                      onChange={(e) => setAddForm({ ...addForm, city: e.target.value })}
                    >
                      {AVAILABLE_INDIAN_HUBS.map((h) => (
                        <option key={h.slug} value={h.slug}>{h.name}, {h.state}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="discovery-form-group">
                  <label className="discovery-label" htmlFor="add-company-address">Office Address / Locality</label>
                  <input
                    id="add-company-address"
                    type="text"
                    className="discovery-input"
                    placeholder="e.g. DN Block, College More, Sector V, Salt Lake, Kolkata - 700091"
                    value={addForm.address}
                    onChange={(e) => setAddForm({ ...addForm, address: e.target.value })}
                  />
                </div>

                <div className="discovery-form-row">
                  <div className="discovery-form-group flex-1">
                    <label className="discovery-label" htmlFor="add-company-email">Contact / HR Email</label>
                    <input
                      id="add-company-email"
                      type="email"
                      className="discovery-input"
                      placeholder="info@company.com"
                      value={addForm.contactEmail}
                      onChange={(e) => setAddForm({ ...addForm, contactEmail: e.target.value })}
                    />
                  </div>

                  <div className="discovery-form-group flex-1">
                    <label className="discovery-label" htmlFor="add-company-phone">Phone Number</label>
                    <input
                      id="add-company-phone"
                      type="tel"
                      className="discovery-input"
                      placeholder="+91 33 4001 0000"
                      value={addForm.contactPhone}
                      onChange={(e) => setAddForm({ ...addForm, contactPhone: e.target.value })}
                    />
                  </div>
                </div>

                <div className="discovery-form-group">
                  <label className="discovery-label" htmlFor="add-company-notes">Notes / Focus</label>
                  <input
                    id="add-company-notes"
                    type="text"
                    className="discovery-input"
                    placeholder="e.g. Custom software, web & mobile app development agency"
                    value={addForm.notes}
                    onChange={(e) => setAddForm({ ...addForm, notes: e.target.value })}
                  />
                </div>
              </div>

              <div className="discovery-modal-footer">
                <button
                  type="button"
                  className="btn-modal-secondary"
                  onClick={() => setShowAddModal(false)}
                  disabled={isAddingCompany}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-modal-primary"
                  disabled={isAddingCompany}
                >
                  {isAddingCompany ? 'Saving...' : 'Save to Directory'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Personalize Pitch Modal */}
      {personalizeCompany && (
        <PersonalizeModal
          company={personalizeCompany}
          onClose={() => setPersonalizeCompany(null)}
          onSaveToNotes={(id, note, nextStatus) => {
            handleCompanyUpdate(id, { notes: note, followUpStatus: nextStatus || 'to_contact' });
          }}
        />
      )}

      {/* Automated ATS Sniffer Modal */}
      {showAtsModal && (
        <div className="modal-backdrop" onClick={() => !isDetectingAts && setShowAtsModal(false)}>
          <div className="discovery-modal-card ats-sniffer-modal-card" style={{ maxWidth: '520px' }} onClick={(e) => e.stopPropagation()}>
            <div className="discovery-modal-header">
              <div className="discovery-header-top-row">
                <div className="discovery-modal-badge">
                  <Zap size={12} />
                  <span>Real-Time ATS Sniffer</span>
                </div>
                <button
                  type="button"
                  className="modal-close-btn"
                  onClick={() => setShowAtsModal(false)}
                  disabled={isDetectingAts}
                  aria-label="Close modal"
                >
                  <X size={15} />
                </button>
              </div>
              <div className="discovery-modal-title-group">
                <h3 className="discovery-modal-title">Detect Company ATS Provider</h3>
                <p className="discovery-modal-subtitle">
                  Inspects company websites and career portals to identify and verify public ATS feeds (Greenhouse, Lever, Ashby, Workable, Recruitee, SmartRecruiters).
                </p>
              </div>
            </div>

            <form onSubmit={handleDetectAts}>
              <div className="discovery-modal-body">
                <div className="discovery-form-group">
                  <label className="discovery-label" htmlFor="ats-company-name">Company Name (Optional)</label>
                  <input
                    id="ats-company-name"
                    type="text"
                    className="discovery-input"
                    placeholder="e.g. Figma, Swiggy, Razorpay"
                    value={atsDetectName}
                    onChange={(e) => setAtsDetectName(e.target.value)}
                  />
                </div>

                <div className="discovery-form-group">
                  <label className="discovery-label" htmlFor="ats-company-url">Company Website or Career URL *</label>
                  <input
                    id="ats-company-url"
                    type="text"
                    className="discovery-input"
                    placeholder="e.g. figma.com or boards.greenhouse.io/figma"
                    value={atsDetectUrl}
                    onChange={(e) => setAtsDetectUrl(e.target.value)}
                    required
                  />
                </div>

                {atsDetectError && (
                  <div className="discovery-error-box">
                    <span>{atsDetectError}</span>
                  </div>
                )}

                {atsDetectResult && (
                  <div className={`ats-result-card ${atsDetectResult.detected ? 'is-detected' : 'is-not-detected'}`}>
                    {atsDetectResult.detected ? (
                      <div>
                        <div className="ats-result-header">
                          <CheckCircle2 size={16} />
                          <span>Verified ATS Feed Found</span>
                        </div>
                        <div className="ats-result-details">
                          <div className="ats-result-row">
                            <span className="ats-result-key">ATS Engine</span>
                            <span className="ats-result-val-badge">{atsDetectResult.ats}</span>
                          </div>
                          <div className="ats-result-row">
                            <span className="ats-result-key">Target Slug</span>
                            <code className="ats-result-code">{atsDetectResult.slug}</code>
                          </div>
                          <div className="ats-result-row">
                            <span className="ats-result-key">Detection Method</span>
                            <span className="ats-result-val">{atsDetectResult.method}</span>
                          </div>
                          {atsDetectResult.sourceUrl && (
                            <div className="ats-result-row">
                              <span className="ats-result-key">Source</span>
                              <a href={atsDetectResult.sourceUrl} target="_blank" rel="noopener noreferrer" className="ats-result-link">
                                {atsDetectResult.sourceUrl}
                              </a>
                            </div>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="ats-result-empty">
                        No supported public ATS board detected for this URL. The company may use custom proprietary portals or gated intranet listings.
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="discovery-modal-footer">
                <button
                  type="button"
                  className="btn-modal-secondary"
                  onClick={() => setShowAtsModal(false)}
                  disabled={isDetectingAts}
                >
                  Close
                </button>
                <button
                  type="submit"
                  className="btn-modal-primary"
                  disabled={isDetectingAts || !atsDetectUrl.trim()}
                >
                  {isDetectingAts ? (
                    <>
                      <span className="btn-spinner" />
                      <span>Sniffing & Verifying...</span>
                    </>
                  ) : (
                    <>
                      <Zap size={14} />
                      <span>Scan & Verify ATS</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
