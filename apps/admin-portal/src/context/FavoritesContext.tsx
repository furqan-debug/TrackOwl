import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

interface Favorite {
    name: string;
    path: string;
}

interface FavoritesContextType {
    favorites: Favorite[];
    toggleFavorite: (name: string, path: string) => void;
    isFavorite: (path: string) => boolean;
}

const FavoritesContext = createContext<FavoritesContextType | undefined>(undefined);

export const FavoritesProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [favorites, setFavorites] = useState<Favorite[]>(() => {
        const saved = localStorage.getItem('digireps_favorites');
        if (saved) {
            try {
                return JSON.parse(saved);
            } catch (e) {
                console.error('Failed to parse favorites from localStorage', e);
            }
        }
        return [];
    });

    useEffect(() => {
        localStorage.setItem('digireps_favorites', JSON.stringify(favorites));
    }, [favorites]);

    const toggleFavorite = useCallback((name: string, path: string) => {
        setFavorites((prev) => {
            const exists = prev.some((f) => f.path === path);
            if (exists) {
                return prev.filter((f) => f.path !== path);
            }
            return [{ name, path }, ...prev];
        });
    }, []);

    const isFavorite = useCallback(
        (path: string) => favorites.some((f) => f.path === path),
        [favorites]
    );

    const value = useMemo(
        () => ({ favorites, toggleFavorite, isFavorite }),
        [favorites, toggleFavorite, isFavorite]
    );

    return (
        <FavoritesContext.Provider value={value}>
            {children}
        </FavoritesContext.Provider>
    );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useFavorites = () => {
    const context = useContext(FavoritesContext);
    if (!context) {
        throw new Error('useFavorites must be used within a FavoritesProvider');
    }
    return context;
};
