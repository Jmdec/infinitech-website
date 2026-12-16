// app/admin/employee-attendance/SettingsDialog.tsx
"use client";

import { useState } from "react";
import { MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { adminApi } from "./api";

interface Settings {
  office_lat: number;
  office_lng: number;
  radius_meters: number;
}

export default function SettingsDialog() {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [radius, setRadius] = useState("100");
  const [note, setNote] = useState("");

  const load = async () => {
    try {
      const { settings } = await adminApi<{ settings: Settings | null }>(
        "settings",
      );
      if (!settings) return;
      setLat(String(settings.office_lat));
      setLng(String(settings.office_lng));
      setRadius(String(settings.radius_meters));
    } catch {
      setNote("Could not load settings.");
    }
  };

  const locate = () => {
    setNote("Getting your location...");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLat(coords.latitude.toFixed(7));
        setLng(coords.longitude.toFixed(7));
        setNote(`Accuracy: ±${Math.round(coords.accuracy)} m`);
      },
      () => setNote("Could not get your location."),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await adminApi("settings", "PUT", {
        office_lat: Number(lat),
        office_lng: Number(lng),
        radius_meters: Number(radius),
      });
      toast({ title: "Saved", description: "Office location updated" });
      setOpen(false);
    } catch (error) {
      setNote(error instanceof Error ? error.message : "Could not save.");
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        if (value) load();
      }}
    >
      <DialogTrigger asChild>
        <Button
          variant="secondary"
          className="bg-white text-blue-900 hover:bg-gray-100"
        >
          <MapPin className="mr-2 h-4 w-4" />
          Office Location
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-md overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>Office Location</DialogTitle>
          <DialogDescription>
            Employees can only time in and out within this area
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-3">
          <Button
            type="button"
            variant="outline"
            className="w-full sm:w-auto"
            onClick={locate}
          >
            Use my current location
          </Button>
          {note && <p className="text-xs text-muted-foreground">{note}</p>}
          {(
            [
              ["lat", "Latitude", lat, setLat],
              ["lng", "Longitude", lng, setLng],
              ["radius", "Radius (meters)", radius, setRadius],
            ] as const
          ).map(([id, label, value, set]) => (
            <div key={id} className="space-y-1">
              <Label htmlFor={id}>{label}</Label>
              <Input
                id={id}
                type="number"
                inputMode="decimal"
                step="any"
                required
                className="text-base sm:text-sm"
                value={value}
                onChange={(e) => set(e.target.value)}
              />
            </div>
          ))}
          <Button type="submit" className="w-full sm:w-auto">
            Save
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
