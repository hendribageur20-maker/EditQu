import cityDuskImg from '../assets/images/clip_city_dusk_1795970837134.jpg';
import mountainSunriseImg from '../assets/images/clip_mountain_sunrise_1795970837682.jpg';
import coffeePourImg from '../assets/images/clip_coffee_pour_1795970838613.jpg';
import { MediaAsset, TimelineClip, VideoFilterId } from '../types';

export const STARTER_MEDIA_ASSETS: MediaAsset[] = [
  {
    id: 'sample-city-dusk',
    name: 'Senja Kota Hujan.mp4',
    sourceType: 'sample',
    srcUrl: cityDuskImg,
    thumbnailUrl: cityDuskImg,
    durationSec: 5,
    width: 1920,
    height: 1080,
  },
  {
    id: 'sample-mountain-sunrise',
    name: 'Puncak Pagi Kabut.mp4',
    sourceType: 'sample',
    srcUrl: mountainSunriseImg,
    thumbnailUrl: mountainSunriseImg,
    durationSec: 5,
    width: 1920,
    height: 1080,
  },
  {
    id: 'sample-coffee-pour',
    name: 'Tuang Espresso Pagi.mp4',
    sourceType: 'sample',
    srcUrl: coffeePourImg,
    thumbnailUrl: coffeePourImg,
    durationSec: 4,
    width: 1920,
    height: 1080,
  },
];

export const FILTER_PRESETS: Array<{
  id: VideoFilterId;
  label: string;
  previewFilter: string;
}> = [
  { id: 'normal', label: 'Normal', previewFilter: 'none' },
  { id: 'vivid', label: 'Vivid', previewFilter: 'saturate(1.45) contrast(1.12)' },
  { id: 'warm', label: 'Warm', previewFilter: 'sepia(0.28) saturate(1.25) brightness(1.04)' },
  { id: 'noir', label: 'Noir', previewFilter: 'grayscale(1) contrast(1.25)' },
  { id: 'cinema', label: 'Cinema', previewFilter: 'contrast(1.2) saturate(0.88) brightness(0.94)' },
  { id: 'fade', label: 'Fade', previewFilter: 'contrast(0.85) brightness(1.08) saturate(0.82)' },
];

export function createTimelineClipFromMedia(asset: MediaAsset): TimelineClip {
  return {
    id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    mediaId: asset.id,
    name: asset.name,
    sourceType: asset.sourceType,
    srcUrl: asset.srcUrl,
    nativeUri: asset.nativeUri,
    thumbnailUrl: asset.thumbnailUrl,
    totalDurationSec: asset.durationSec,
    trimStartSec: 0,
    trimEndSec: asset.durationSec,
    speed: 1,
    volume: 100,
    muted: false,
    filter: 'normal',
    brightness: 0,
    contrast: 0,
    saturation: 0,
  };
}
