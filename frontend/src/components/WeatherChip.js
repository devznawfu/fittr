import React from "react";
import { useWeather } from "../hooks/useWeather";

export default function WeatherChip({ compact = false }) {
  const { weather, loading } = useWeather();

  if (loading || !weather) {
    return (
      <div className="inline-flex items-center space-x-2 px-3 py-1.5 rounded-lg bg-[#F2ECE0] text-[#3B322C]/50 text-xs border border-[#3B322C]/10">
        <span className="w-1.5 h-1.5 rounded-full bg-[#85A389] animate-pulse"></span>
        <span>Fetching local climate...</span>
      </div>
    );
  }

  const { temperature, condition, description, advice } = weather;

  if (compact) {
    return (
      <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-[#F2ECE0] text-[#3B322C] text-xs border border-[#3B322C]/10">
        <span className="font-semibold">{Math.round(temperature)}°C</span>
        <span className="text-[#3B322C]/60">•</span>
        <span className="text-[#3B322C]/70">{condition}</span>
      </div>
    );
  }

  return (
    <div className="p-4 rounded-xl bg-[#F2ECE0]/70 border border-[#3B322C]/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-center space-x-3">
        <div className="w-10 h-10 rounded-lg bg-[#EAE0D0] flex items-center justify-center text-sm font-semibold text-[#3B322C]">
          {Math.round(temperature)}°
        </div>
        <div>
          <div className="text-xs font-semibold text-[#3B322C]">
            {condition} <span className="font-normal text-[#3B322C]/60">({description})</span>
          </div>
          <div className="text-[11px] text-[#85A389] font-medium mt-0.5">
            {advice}
          </div>
        </div>
      </div>
      <div className="text-[10px] text-[#3B322C]/40 self-end sm:self-center">
        Synced live
      </div>
    </div>
  );
}

