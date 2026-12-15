import { useState, useEffect, useRef, useCallback } from "react";

interface AutocompleteInputProps {
  value: string;
  onChange: (val: string) => void;
  voucher: string;
  type: string;
  placeholder?: string;
  required?: boolean;
}

export default function AutocompleteInput({
  value,
  onChange,
  voucher,
  type,
  placeholder = "",
  required = false,
}: AutocompleteInputProps) {
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const cacheRef = useRef<Record<string, string[]>>({}); // in-memory cache
  const abortRef = useRef<AbortController | null>(null);
  const LARAVEL_API_URL = process.env.NEXT_PUBLIC_API_URL;

  const fetchSuggestions = useCallback(
    async (query: string) => {
      if (!query.trim()) {
        setSuggestions([]);
        return;
      }

      const cacheKey = `${voucher}:${type}:${query}`;

      // Return cached result instantly
      if (cacheRef.current[cacheKey]) {
        setSuggestions(cacheRef.current[cacheKey]);
        setShowDropdown(true);
        return;
      }

      // Cancel previous in-flight request
      if (abortRef.current) {
        abortRef.current.abort();
      }
      abortRef.current = new AbortController();

      setIsLoading(true);
      try {
        const res = await fetch(
          `${LARAVEL_API_URL}/autocomplete/input?voucher=${voucher}&field=${type}&query=${encodeURIComponent(query)}`,
          { signal: abortRef.current.signal },
        );
        const data = await res.json();

        // Store in cache
        cacheRef.current[cacheKey] = data;

        setSuggestions(data);
        setShowDropdown(true);
      } catch (error: any) {
        if (error.name !== "AbortError") {
          console.error("Autocomplete fetch error:", error);
        }
      } finally {
        setIsLoading(false);
      }
    },
    [voucher, type, LARAVEL_API_URL],
  );

  useEffect(() => {
    if (!value) {
      setSuggestions([]);
      setShowDropdown(false);
      return;
    }

    // Reduced debounce to 150ms
    const handler = setTimeout(() => fetchSuggestions(value), 150);
    return () => clearTimeout(handler);
  }, [value, fetchSuggestions]);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setShowDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSelect = (val: string) => {
    onChange(val);
    setShowDropdown(false);
  };

  return (
    <div className="relative" ref={dropdownRef}>
      <input
        type="text"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setShowDropdown(true);
        }}
        placeholder={placeholder}
        className="flex h-10 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm ring-offset-white file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-950 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-800 dark:bg-slate-950 dark:ring-offset-slate-950 dark:placeholder:text-slate-400 dark:focus-visible:ring-slate-300"
        autoComplete="off"
        required={required}
      />

      {showDropdown && (suggestions.length > 0 || isLoading) && (
        <ul className="absolute bg-white border w-full mt-1 rounded shadow max-h-40 overflow-auto z-10">
          {isLoading ? (
            <li className="p-2 text-slate-400 text-sm">Loading...</li>
          ) : (
            suggestions.map((s) => (
              <li
                key={s}
                className="p-2 hover:bg-gray-200 cursor-pointer"
                onClick={() => handleSelect(s)}
              >
                {s}
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
