import { useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { MapPin, Phone, Clock } from 'lucide-react';
import type { DispensingStation } from '../lib/types.ts';

interface CircleLike {
  setMap: (map: unknown) => void;
}

interface CoverageCirclesProps {
  stations: DispensingStation[];
  selectedId: number | null;
}

function CoverageCircles({ stations, selectedId }: CoverageCirclesProps) {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const circlesRef = useRef<CircleLike[]>([]);

  useEffect(() => {
    if (!map || !mapsLib) return;
    for (const c of circlesRef.current) {
      c.setMap(null);
    }
    circlesRef.current = [];

    const CircleCtor = (mapsLib as unknown as { Circle?: new (opts: Record<string, unknown>) => CircleLike }).Circle;
    if (!CircleCtor) return;

    for (const st of stations) {
      const isSelected = st.id === selectedId;
      const circle = new CircleCtor({
        map,
        center: { lat: st.latitude, lng: st.longitude },
        radius: (st.coverageRadiusKm || 10) * 1000,
        strokeColor: isSelected ? '#123D35' : '#2C6E5D',
        strokeOpacity: isSelected ? 0.85 : 0.45,
        strokeWeight: isSelected ? 2 : 1.5,
        fillColor: isSelected ? '#123D35' : '#65A38A',
        fillOpacity: isSelected ? 0.16 : 0.08,
        clickable: false,
      });
      circlesRef.current.push(circle);
    }

    return () => {
      for (const c of circlesRef.current) {
        c.setMap(null);
      }
      circlesRef.current = [];
    };
  }, [map, mapsLib, stations, selectedId]);

  return null;
}

interface StationMapProps {
  stations: DispensingStation[];
  selectedStationId?: number | null;
  onSelectStation?: (station: DispensingStation) => void;
  heightClass?: string;
}

export function StationMap({
  stations,
  selectedStationId = null,
  onSelectStation,
  heightClass = 'h-[420px]',
}: StationMapProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
  const [activeStation, setActiveStation] = useState<DispensingStation | null>(null);
  const [mapError, setMapError] = useState(false);

  useEffect(() => {
    const onQuota = () => setMapError(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  const center = stations[0]
    ? { lat: stations[0].latitude, lng: stations[0].longitude }
    : { lat: 22.5645, lng: 72.9289 };

  if (!apiKey || mapError) {
    return (
      <div
        className={`${heightClass} w-full rounded-xl border border-[#C8DCCD] bg-[#E5F1E8]/50 p-6 flex flex-col justify-between overflow-y-auto`}
      >
        <div>
          <div className="flex items-center gap-2 text-[#123D35] font-semibold mb-1">
            <MapPin className="w-5 h-5" />
            <span>10 km Dispensing Station Coverage Directory</span>
          </div>
          <p className="text-sm text-[#24332D]/75 mb-4">
            Interactive map tiles are currently unavailable. You can still browse and select any nearby station below.
          </p>
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          {stations.map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => onSelectStation?.(st)}
              className={`text-left p-4 rounded-xl border transition-colors ${
                st.id === selectedStationId
                  ? 'border-[#123D35] bg-white'
                  : 'border-[#C8DCCD] bg-white/80 hover:bg-white'
              }`}
            >
              <p className="font-semibold text-[#123D35]">{st.name}</p>
              <p className="text-xs text-[#24332D]/70 mt-1">
                {st.village}, {st.district} · {st.coverageRadiusKm} km coverage
              </p>
              {st.distanceKm !== undefined && (
                <p className="text-xs font-mono tabular-nums text-[#24332D]/80 mt-1">
                  {st.distanceKm} km away · {st.status}
                </p>
              )}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className={`${heightClass} w-full rounded-xl overflow-hidden border border-[#C8DCCD] bg-[#E5F1E8]/30`}>
      <APIProvider apiKey={apiKey} language="en" region="IN">
        <GoogleMap
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          defaultCenter={center}
          defaultZoom={11}
          gestureHandling="greedy"
          disableDefaultUI={false}
          className="w-full h-full"
        >
          <CoverageCircles stations={stations} selectedId={selectedStationId} />
          {stations.map((st) => {
            const isSelected = st.id === selectedStationId;
            return (
              <AdvancedMarker
                key={st.id}
                position={{ lat: st.latitude, lng: st.longitude }}
                title={`${st.name} (${st.coverageRadiusKm} km coverage)`}
                onClick={() => {
                  setActiveStation(st);
                  onSelectStation?.(st);
                }}
              >
                <Pin
                  background={isSelected ? '#123D35' : st.status === 'busy' ? '#D49A55' : '#2C6E5D'}
                  borderColor="#FFFFFF"
                  glyphColor="#FFFFFF"
                />
              </AdvancedMarker>
            );
          })}
          {activeStation && (
            <InfoWindow
              position={{ lat: activeStation.latitude, lng: activeStation.longitude }}
              onCloseClick={() => setActiveStation(null)}
            >
              <div className="p-1 max-w-[230px] text-[#24332D]">
                <p className="font-semibold text-sm text-[#123D35]">{activeStation.name}</p>
                <p className="text-xs text-[#24332D]/80 mt-0.5">{activeStation.address}</p>
                <div className="mt-2 space-y-1 text-xs">
                  <p className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#123D35]" />
                    <span>{activeStation.operatingHours}</span>
                  </p>
                  <p className="flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-[#123D35]" />
                    <span>{activeStation.phone}</span>
                  </p>
                  <p className="font-mono tabular-nums text-[#123D35] pt-0.5">
                    {activeStation.coverageRadiusKm} km radius
                    {activeStation.distanceKm !== undefined ? ` · ${activeStation.distanceKm} km away` : ''}
                  </p>
                </div>
                {onSelectStation && (
                  <button
                    type="button"
                    onClick={() => onSelectStation(activeStation)}
                    className="mt-2 w-full py-1.5 px-3 text-xs font-semibold rounded-lg bg-[#123D35] text-white hover:bg-[#0B2A24]"
                  >
                    {selectedStationId === activeStation.id ? 'Assigned Station' : 'Select This Station'}
                  </button>
                )}
              </div>
            </InfoWindow>
          )}
        </GoogleMap>
      </APIProvider>
    </div>
  );
}
