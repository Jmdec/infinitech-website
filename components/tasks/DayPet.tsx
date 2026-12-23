"use client";
// components/tasks/DayPet.tsx

import { useEffect, useState } from "react";

export default function DayPet({ count }: { count: number }) {
  const [species, setSpecies] = useState("bird");

  // Same species as your dashboard pet.
  useEffect(() => {
    try {
      setSpecies(
        localStorage.getItem("employee-dashboard-pet-species-v1") ?? "bird",
      );
    } catch {
      /* keep the bird */
    }
  }, []);

  if (count < 1) return null;

  // 1–2 egg, 3–4 hatchling, 5–6 child, 7+ big pet with crown
  const stage = count >= 7 ? 3 : count >= 5 ? 2 : count >= 3 ? 1 : 0;
  const src = stage === 0 ? "/pets/egg.png" : `/pets/${species}/${stage}.png`;

  return (
    <span className="group relative mx-auto mt-1 block h-10 w-10">
      {count >= 7 && (
        <span aria-hidden="true" className="absolute -top-2 right-0 text-xs">
          👑
        </span>
      )}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        alt=""
        src={src}
        className="h-10 w-10 object-contain motion-safe:group-hover:animate-bounce"
      />
    </span>
  );
}
