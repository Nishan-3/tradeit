import { BrowserRouter, Link, Route, Routes } from "react-router";
import { AuthProvider } from "./auth/AuthContext";
import { GuestRoute, ProtectedRoute } from "./auth/AuthRoutes";
import { AccountActions } from "./components/AccountActions";
import { Navbar } from "./components/Navbar";
import { AuthPage } from "./pages/AuthPage";
import { createListingPath, editListingRoute, listingDetailRoute, listingManagementPath } from "./listings/paths";
import { ListingDetailPage } from "./pages/ListingDetailPage";
import { ListingEditorPage } from "./pages/ListingEditorPage";
import { MyTradesPage } from "./pages/MyTradesPage";
import { MyExchangesPage } from "./pages/MyExchangesPage";
import { MyListingsPage } from "./pages/MyListingsPage";
import { MarketplacePage } from "./pages/MarketplacePage";
import { OffersReceivedPage } from "./pages/OffersReceivedPage";
import { myExchangesPath, myTradesPath, offersReceivedPath } from "./auth/paths";

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Navbar accountActions={<AccountActions />} />
        <Routes>
          <Route path="/" element={<MarketplacePage />} />
          <Route path={listingDetailRoute} element={<ListingDetailPage />} />
          <Route element={<GuestRoute />}>
            <Route path="/login" element={<AuthPage mode="login" key="login" />} />
            <Route path="/register" element={<AuthPage mode="register" key="register" />} />
          </Route>
          <Route element={<ProtectedRoute />}>
            <Route path={myTradesPath} element={<MyTradesPage />} />
            <Route path={myExchangesPath} element={<MyExchangesPage />} />
            <Route path={offersReceivedPath} element={<OffersReceivedPage />} />
            <Route path={listingManagementPath} element={<MyListingsPage />} />
            <Route path={createListingPath} element={<ListingEditorPage mode="create" />} />
            <Route path={editListingRoute} element={<ListingEditorPage mode="edit" />} />
          </Route>
          <Route path="*" element={
            <main className="mx-auto max-w-6xl px-5 py-10 sm:px-8">
              <h1 className="text-3xl font-bold tracking-tight">Page not found</h1>
              <Link to="/" className="mt-3 inline-block font-semibold text-brand underline">Back to marketplace</Link>
            </main>
          } />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
