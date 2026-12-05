"use client";

import { useEffect, useState, useCallback } from "react";
import toast from "react-hot-toast";
import Link from "next/link";
import Navbar from "@/app/(website)/_components/Navbar";
import Footer from "@/app/(website)/_components/Footer";
import { useCart } from "@/contexts/cart-context";
import { useAuth } from "@/contexts/auth-context";
import { useRouter } from "next/navigation";
import Script from "next/script";
import {
  getAddresses,
  createAddress,
  placeOrder,
  registerApi,
  setToken,
  getProductImageUrl,
  initiateRazorpayPayment,
  verifyRazorpayPayment,
  getActiveCoupons,
  getGreenPoints,
  type UserAddress,
  type Coupon,
} from "@/lib/api";

export default function CartPage() {
  const router = useRouter();
  const { user, login } = useAuth();
  const { cart, loading, fetchCart, updateQty, removeFromCart, clearCart, applyCouponToCart, removeCouponFromCart, setAgentCodeToCart, removeAgentCodeFromCart } = useCart();

  // Auth Form states
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [isBusiness, setIsBusiness] = useState(false);
  const [businessName, setBusinessName] = useState("");
  const [gstin, setGstin] = useState("");

  // Address states
  const [addresses, setAddresses] = useState<UserAddress[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<number | null>(null);
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [addrName, setAddrName] = useState("");
  const [addrLine1, setAddrLine1] = useState("");
  const [addrLine2, setAddrLine2] = useState("");
  const [addrCity, setAddrCity] = useState("");
  const [addrState, setAddrState] = useState("");
  const [addrPostalCode, setAddrPostalCode] = useState("");
  const [addrMobile, setAddrMobile] = useState("");
  const [addressSubmitting, setAddressSubmitting] = useState(false);

  // Payment states
  const [paymentMethod] = useState<"online">("online");
  const [checkoutSubmitting, setCheckoutSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");
  
  // Coupon states
  const [promoCode, setPromoCode] = useState("");
  const [applyingCoupon, setApplyingCoupon] = useState(false);
  const [availableCoupons, setAvailableCoupons] = useState<Coupon[]>([]);

  // Agent Code states
  const [showAgentCodeInput, setShowAgentCodeInput] = useState(false);
  const [agentCodeInput, setAgentCodeInput] = useState("");
  const [applyingAgentCode, setApplyingAgentCode] = useState(false);

  // Green Points states
  const [greenPointsBalance, setGreenPointsBalance] = useState(0);
  const [useGreenPoints, setUseGreenPoints] = useState(false);

  // WhatsApp marketing consent (order updates are sent regardless)
  const [whatsappOptIn, setWhatsappOptIn] = useState(false);

  useEffect(() => {
    getActiveCoupons()
      .then((res) => {
        if (res.data) setAvailableCoupons(res.data);
      })
      .catch(() => setAvailableCoupons([]));
  }, []);

  useEffect(() => {
    if (user) {
      getGreenPoints()
        .then((res) => {
          if (res.data) setGreenPointsBalance(res.data.green_points);
        })
        .catch(() => setGreenPointsBalance(0));
    }
  }, [user]);

  // Load addresses when user logs in
  const loadAddresses = useCallback(async () => {
    if (!user) return;
    try {
      const res = await getAddresses();
      setAddresses(res.data);
      if (res.data.length > 0) {
        const defaultAddr = res.data.find((a) => a.is_default);
        setSelectedAddressId(defaultAddr ? defaultAddr.id : res.data[0].id);
      }
    } catch {
      setAddresses([]);
    }
  }, [user]);

  useEffect(() => {
    loadAddresses();
  }, [loadAddresses]);

  // Auth Submit Handler
  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    setAuthSubmitting(true);

    try {
      if (authMode === "login") {
        await login(email.trim(), password);
      } else {
        if (password !== confirmPassword) {
          throw new Error("Passwords do not match.");
        }
        if (password.length < 8) {
          throw new Error("Password must be at least 8 characters.");
        }
        const res = await registerApi(
          name.trim(),
          email.trim(),
          password,
          confirmPassword,
          phone.trim() || undefined,
          isBusiness ? "vendor" : "consumer",
          isBusiness ? (gstin.trim() || undefined) : undefined,
          isBusiness ? (businessName.trim() || undefined) : undefined
        );
        setToken(res.data.token);
        localStorage.setItem("ourth_auth_user", JSON.stringify({ ...res.data.user }));
        // Refresh auth state by reloading window or setting manually
        window.location.reload();
      }
    } catch (err: any) {
      setAuthError(err?.message ?? "Authentication failed.");
    } finally {
      setAuthSubmitting(false);
    }
  };

  // Add Address Handler
  const handleAddAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddressSubmitting(true);
    try {
      const res = await createAddress({
        name: addrName.trim(),
        address_line1: addrLine1.trim(),
        address_line2: addrLine2.trim() || null,
        city: addrCity.trim(),
        state: addrState.trim(),
        postal_code: addrPostalCode.trim(),
        mobile: addrMobile.trim(),
        is_default: addresses.length === 0, // make default if first address
      });
      setAddresses((prev) => [...prev, res.data]);
      setSelectedAddressId(res.data.id);
      setShowAddressForm(false);
      // Reset form
      setAddrName("");
      setAddrLine1("");
      setAddrLine2("");
      setAddrCity("");
      setAddrState("");
      setAddrPostalCode("");
      setAddrMobile("");
    } catch (err: any) {
      toast.error(err?.message ?? "Failed to add address.");
    } finally {
      setAddressSubmitting(false);
    }
  };

  // Checkout Handler
  const handleCheckout = async () => {
    const activeAddress = addresses.find((a) => a.id === selectedAddressId);
    if (!activeAddress) {
      toast.error("Please select a delivery address.");
      return;
    }

    setCheckoutSubmitting(true);
    setCheckoutError("");
    try {
      // 1. Create the base order on our backend
      const res = await placeOrder({
        delivery_address_line1: activeAddress.address_line1,
        delivery_address_line2: activeAddress.address_line2,
        delivery_city: activeAddress.city ?? "",
        delivery_state: activeAddress.state ?? "",
        delivery_postal_code: activeAddress.postal_code ?? "",
        delivery_phone: activeAddress.mobile ?? "",
        payment_method: "upi",
        order_type: user?.role === "vendor" ? "b2b" : "b2c",
        source: "website",
        use_green_points: useGreenPoints,
        whatsapp_opt_in: whatsappOptIn,
      });

      const orderId = res.data.id;

      // 2. Initiate Razorpay online payment flow
      const rzpInit = await initiateRazorpayPayment(orderId);
      
      const options = {
        key: rzpInit.data.key,
        amount: rzpInit.data.amount,
        currency: rzpInit.data.currency,
        name: "Ourth",
        description: "Order Payment",
        order_id: rzpInit.data.razorpay_order_id,
        handler: async function (response: any) {
          try {
            setCheckoutSubmitting(true);
            await verifyRazorpayPayment(orderId, {
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });
            
            await clearCart();
            toast.success("Payment successful! Order placed.");
            router.replace("/client/dashboard");
          } catch (err: any) {
            setCheckoutError(err?.message ?? "Payment verification failed.");
            setCheckoutSubmitting(false);
          }
        },
        prefill: {
          name: user?.name,
          email: user?.email,
          contact: activeAddress.mobile,
        },
        theme: {
          color: "#25784C",
        },
      };

      const rzp = new (window as any).Razorpay(options);
      rzp.on('payment.failed', function (response: any){
         setCheckoutError(response.error.description || "Payment failed");
         setCheckoutSubmitting(false);
      });
      rzp.open();

    } catch (err: any) {
      setCheckoutError(err?.message ?? "Checkout failed.");
      setCheckoutSubmitting(false);
    }
  };

  const handleApplyCoupon = async () => {
    if (!promoCode.trim()) return;
    setApplyingCoupon(true);
    try {
      await applyCouponToCart(promoCode.trim());
      setPromoCode("");
    } catch (e) {
      // toast already handled in context
    } finally {
      setApplyingCoupon(false);
    }
  };

  const handleRemoveCoupon = async () => {
    setApplyingCoupon(true);
    try {
      await removeCouponFromCart();
    } catch (e) {
      // toast already handled in context
    } finally {
      setApplyingCoupon(false);
    }
  };

  const handleApplyAgentCode = async (customCode?: string) => {
    const codeToApply = customCode !== undefined ? customCode : agentCodeInput.trim().toUpperCase();
    setApplyingAgentCode(true);
    try {
      await setAgentCodeToCart(codeToApply || undefined);
      setAgentCodeInput("");
    } catch (e) {
      // toast already handled in context
    } finally {
      setApplyingAgentCode(false);
    }
  };

  const handleRemoveAgentCode = async () => {
    setApplyingAgentCode(true);
    try {
      await removeAgentCodeFromCart();
    } catch (e) {
      // toast already handled in context
    } finally {
      setApplyingAgentCode(false);
    }
  };

  const items = cart?.items ?? [];
  const total = parseFloat(cart?.total_amount ?? "0.00");
  const subtotal = items.reduce((sum, item) => sum + parseFloat(item.total_price), 0);
  const discountAmount = parseFloat(cart?.discount_amount ?? "0.00");

  return (
    <>
      <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="lazyOnload" />
      <main className="min-h-screen bg-[#FAF8F3] pt-36 pb-24 font-['IBM_Plex_Sans']">
      <div className="mx-auto max-w-[1625px] px-4 lg:px-[146px] w-full">
        {/* Title */}
        <h1 
          className="font-semibold text-[48px] leading-[62px] mb-10 text-left"
          style={{ fontFamily: "'IBM Plex Sans', sans-serif", color: "#2B4D0E" }}
        >
          Cart
        </h1>

        {items.length === 0 ? (
          <div className="w-full max-w-[1039px] bg-white/85 backdrop-blur-xl border border-white/40 shadow-lg rounded-[5px] p-10 text-center space-y-6 mx-auto">
            <span className="text-6xl block">🛒</span>
            <h2 className="text-[32px] font-bold text-[#2C1F13]" style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}>Your cart is empty</h2>
            <p className="text-[20px] text-gray-600" style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}>
              Browse our tableware products and add items to your cart to purchase them.
            </p>
            <Link
              href="/products"
              className="inline-flex items-center justify-center px-8 py-3.5 rounded-[30px] bg-[#25784C] text-white font-semibold border-[1.5px] border-black hover:scale-105 transition text-[24px]"
              style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}
            >
              Browse Products
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start w-full">
            {/* Left Column: Cart Items & Addresses */}
            <div className="lg:col-span-7 space-y-8 w-full">
              {items.map((item) => (
                <div 
                  key={item.id} 
                  className="w-full bg-white/85 backdrop-blur-xl border border-white/40 shadow-lg rounded-[5px] p-4 flex flex-col md:flex-row gap-4 items-center relative"
                >
                  {/* Remove Button */}
                  <button
                    onClick={() => removeFromCart(item.id)}
                    className="absolute top-4 right-4 text-xs font-semibold text-red-500 hover:text-red-700 transition"
                  >
                    Remove
                  </button>

                  {/* Image */}
                  <div className="w-[120px] h-[120px] border-[1.5px] border-black rounded-[5px] bg-white flex items-center justify-center p-2 shadow-[0px_4px_4px_rgba(0,0,0,0.1)] flex-shrink-0">
                    <img
                      src={getProductImageUrl(item.product?.primary_image_url, item.product?.name)}
                      alt={item.product?.name ?? "Product"}
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>

                  {/* Product Details */}
                  <div className="flex-grow space-y-3 flex flex-col justify-between h-full py-1 w-full text-center md:text-left">
                    <div>
                      {/* Category Badge */}
                      <span 
                        className="inline-flex px-4 py-1 bg-[#C7E08E] rounded-[30px] items-center justify-center text-[14px] font-medium text-black"
                        style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}
                      >
                        {item.product?.category?.name || "Bowls"}
                      </span>
                      {/* Name */}
                      <h3 
                        className="text-black font-semibold text-[20px] leading-[24px] mt-2"
                        style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}
                      >
                        {item.product?.name ?? "6N Panipuri Bowls"}
                      </h3>
                    </div>
                    {/* Pack Info */}
                    {item.productPack?.name && (
                      <p 
                        className="text-[16px] text-[#444444] font-normal"
                        style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}
                      >
                        {item.productPack.name}
                      </p>
                    )}
                  </div>

                  {/* Quantity & Price */}
                  <div className="flex flex-col items-center md:items-end justify-between h-full py-1 flex-shrink-0 gap-4 w-full md:w-auto">
                    <span 
                      className="text-black font-semibold text-[24px] leading-[28px]"
                      style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}
                    >
                      ₹{(() => {
                        const p = parseFloat(item.unit_price || item.total_price || item.product?.discounted_price || item.product?.base_price || "0");
                        const valid = isNaN(p) ? 0 : p;
                        return (valid * (item.quantity || 1)).toFixed(0);
                      })()}
                    </span>
                    {/* Qty Selector */}
                    <div className="flex items-center justify-between w-[110px] h-[36px] rounded-[30px] bg-[#FAF8F3] px-3 shadow-sm">
                      <button
                        onClick={() => updateQty(item.id, Math.max(1, item.quantity - 1))}
                        className="text-[24px] font-normal text-black pb-0.5 hover:scale-110 active:scale-95 transition flex items-center justify-center"
                        style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}
                      >
                        -
                      </button>
                      <span className="text-[16px] font-medium text-black" style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}>
                        {item.quantity}
                      </span>
                      <button
                        onClick={() => updateQty(item.id, item.quantity + 1)}
                        className="text-[24px] font-normal text-black pb-0.5 hover:scale-110 active:scale-95 transition flex items-center justify-center"
                        style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>
              ))}

              {/* Delivery Addresses & Payment section (if user logged in) */}
              {user && (
                <div className="space-y-6">
                  {/* Address Section */}
                  <div className="w-full bg-white/85 backdrop-blur-xl border border-white/40 shadow-lg rounded-[5px] p-6">
                    <div className="flex justify-between items-center mb-6">
                      <h3 className="text-[32px] font-bold text-[#2B4D0E]" style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}>
                        Delivery Address
                      </h3>
                      {!showAddressForm && (
                        <button
                          onClick={() => setShowAddressForm(true)}
                          className="px-4 py-2 bg-[#C7E08E] rounded-[30px] text-black font-semibold text-[18px] hover:scale-105 transition shadow-sm"
                        >
                          + Add Address
                        </button>
                      )}
                    </div>

                    {showAddressForm ? (
                      <form onSubmit={handleAddAddress} className="space-y-4 pt-2">
                        <input
                          required
                          value={addrName}
                          onChange={(e) => setAddrName(e.target.value)}
                          placeholder="Recipient Name (e.g. Sahil)"
                          className="w-full rounded-[5px] border-[1.5px] border-black px-4 py-3 text-[18px] font-bold text-black placeholder-gray-500 bg-[#FAF8F3] outline-none focus:ring-2 focus:ring-[#25784C]"
                        />
                        <input
                          required
                          value={addrLine1}
                          onChange={(e) => setAddrLine1(e.target.value)}
                          placeholder="Address Line 1"
                          className="w-full rounded-[5px] border-[1.5px] border-black px-4 py-3 text-[18px] font-bold text-black placeholder-gray-500 bg-[#FAF8F3] outline-none focus:ring-2 focus:ring-[#25784C]"
                        />
                        <input
                          value={addrLine2}
                          onChange={(e) => setAddrLine2(e.target.value)}
                          placeholder="Address Line 2 (Optional)"
                          className="w-full rounded-[5px] border-[1.5px] border-black px-4 py-3 text-[18px] font-bold text-black placeholder-gray-500 bg-[#FAF8F3] outline-none focus:ring-2 focus:ring-[#25784C]"
                        />
                        <div className="grid grid-cols-2 gap-4">
                          <input
                            required
                            value={addrCity}
                            onChange={(e) => setAddrCity(e.target.value)}
                            placeholder="City"
                            className="rounded-[5px] border-[1.5px] border-black px-4 py-3 text-[18px] font-bold text-black placeholder-gray-500 bg-[#FAF8F3] outline-none focus:ring-2 focus:ring-[#25784C]"
                          />
                          <input
                            required
                            value={addrState}
                            onChange={(e) => setAddrState(e.target.value)}
                            placeholder="State"
                            className="rounded-[5px] border-[1.5px] border-black px-4 py-3 text-[18px] font-bold text-black placeholder-gray-500 bg-[#FAF8F3] outline-none focus:ring-2 focus:ring-[#25784C]"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                          <input
                            required
                            value={addrPostalCode}
                            onChange={(e) => setAddrPostalCode(e.target.value)}
                            placeholder="Pincode"
                            className="rounded-[5px] border-[1.5px] border-black px-4 py-3 text-[18px] font-bold text-black placeholder-gray-500 bg-[#FAF8F3] outline-none focus:ring-2 focus:ring-[#25784C]"
                          />
                          <input
                            required
                            value={addrMobile}
                            onChange={(e) => setAddrMobile(e.target.value)}
                            placeholder="Mobile (10 digits)"
                            className="rounded-[5px] border-[1.5px] border-black px-4 py-3 text-[18px] font-bold text-black placeholder-gray-500 bg-[#FAF8F3] outline-none focus:ring-2 focus:ring-[#25784C]"
                          />
                        </div>

                        <div className="flex gap-4 pt-2">
                          <button
                            type="button"
                            onClick={() => setShowAddressForm(false)}
                            className="flex-1 border-[1.5px] border-black py-3 rounded-[30px] text-[18px] font-semibold text-black bg-[#FAF8F3] "
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={addressSubmitting}
                            className="flex-1 bg-[#25784C] text-white py-3 rounded-[30px] text-[18px] font-semibold border-[1.5px] border-black "
                          >
                            Save Address
                          </button>
                        </div>
                      </form>
                    ) : addresses.length === 0 ? (
                      <p className="text-gray-500 py-4 text-center text-[20px]" style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}>
                        No delivery addresses found. Add one to complete checkout.
                      </p>
                    ) : (
                      <div className="space-y-4">
                        {addresses.map((addr) => (
                          <label
                            key={addr.id}
                            className={`flex items-start gap-4 p-4 rounded-[5px] transition duration-200 cursor-pointer shadow-sm ${
                              selectedAddressId === addr.id
                                ? "bg-[#C7E08E]"
                                : "bg-[#FAF8F3]"
                            }`}
                          >
                            <input
                              type="radio"
                              name="address"
                              checked={selectedAddressId === addr.id}
                              onChange={() => setSelectedAddressId(addr.id)}
                              className="mt-1.5 h-5 w-5 accent-black"
                            />
                            <div className="text-[18px] space-y-1 text-black" style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}>
                              <span className="font-bold text-[22px] block">
                                {addr.name}
                              </span>
                              <span>{addr.address_line1}</span>
                              {addr.address_line2 && <span>, {addr.address_line2}</span>}
                              <span className="block">
                                {addr.city}, {addr.state} - {addr.postal_code}
                              </span>
                              <span className="block font-semibold">Mobile: {addr.mobile}</span>
                            </div>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Payment Method Section */}
                  <div className="w-full bg-white/85 backdrop-blur-xl border border-white/40 shadow-lg rounded-[5px] p-6">
                    <h3 className="text-[32px] font-bold text-[#2B4D0E] mb-4" style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}>
                      Payment Method
                    </h3>
                    <div className="flex items-center justify-between p-4 rounded-[5px] bg-[#C7E08E]/30 border-2 border-[#2B4D0E]/30 text-black">
                      <div className="flex items-center space-x-3">
                        <span className="text-3xl">💳</span>
                        <div>
                          <p className="text-lg font-bold text-[#2B4D0E]" style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}>
                            Online Payment (UPI, Cards, NetBanking)
                          </p>
                          <p className="text-xs text-gray-600 font-normal">
                            100% Secure &amp; Instant Verification via Razorpay
                          </p>
                        </div>
                      </div>
                      <span className="px-3 py-1 bg-[#2B4D0E] text-white text-xs font-semibold rounded-full uppercase tracking-wider">
                        Active
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Right Column: Summary Card or Auth Panel */}
            <div className="lg:col-span-5 space-y-8 w-full">
              {!user ? (
                /* Auth Form (if not logged in) */
                <div className="w-full bg-white/85 backdrop-blur-xl border border-white/40 shadow-lg rounded-[5px] p-6">
                  <div className="flex border-b border-black mb-6">
                    <button
                      onClick={() => { setAuthMode("login"); setAuthError(""); }}
                      className={`flex-1 pb-4 text-center font-bold border-b-[3px] text-[20px] transition duration-200 ${
                        authMode === "login"
                          ? "border-black text-black"
                          : "border-transparent text-gray-400"
                      }`}
                    >
                      Sign In
                    </button>
                    <button
                      onClick={() => { setAuthMode("register"); setAuthError(""); }}
                      className={`flex-1 pb-4 text-center font-bold border-b-[3px] text-[20px] transition duration-200 ${
                        authMode === "register"
                          ? "border-black text-black"
                          : "border-transparent text-gray-400"
                      }`}
                    >
                      Sign Up
                    </button>
                  </div>

                  <h3 className="text-[24px] font-bold text-[#2B4D0E] mb-6" style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}>
                    {authMode === "login" ? "Sign in to place order" : "Create a consumer account"}
                  </h3>

                  {authError && (
                    <div className="rounded-[5px] bg-red-50 border border-red-500 px-4 py-3 text-sm text-red-600 mb-6">
                      {authError}
                    </div>
                  )}

                  <form onSubmit={handleAuthSubmit} className="space-y-4">
                    {authMode === "register" && (
                      <div>
                        <label className="mb-1.5 block text-xs font-bold text-gray-500 uppercase">
                          Full Name
                        </label>
                        <input
                          type="text"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Jane Doe"
                          minLength={3}
                          maxLength={50}
                          className="w-full rounded-[5px] border-[1.5px] border-black bg-[#FAF8F3] px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[#25784C] transition"
                        />
                      </div>
                    )}

                    <div>
                      <label className="mb-1.5 block text-xs font-bold text-gray-500 uppercase">
                        Email Address
                      </label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full rounded-[5px] border-[1.5px] border-black bg-[#FAF8F3] px-4 py-3 text-[16px] font-bold text-black placeholder-gray-400 outline-none focus:ring-2 focus:ring-[#25784C] transition"
                      />
                    </div>

                    {authMode === "register" && (
                      <div>
                        <label className="mb-1.5 block text-xs font-bold text-gray-500 uppercase">
                          Mobile Number (optional)
                        </label>
                        <input
                          type="text"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="9876543210"
                          maxLength={10}
                          pattern="[0-9]{10}"
                          title="Please enter a valid 10-digit mobile number"
                          className="w-full rounded-[5px] border-[1.5px] border-black bg-[#FAF8F3] px-4 py-3 text-[16px] font-bold text-black placeholder-gray-400 outline-none focus:ring-2 focus:ring-[#25784C] transition"
                        />
                      </div>
                    )}

                    {authMode === "register" && (
                      <div className="flex items-center gap-2 py-1">
                        <input
                          type="checkbox"
                          id="isBusiness"
                          checked={isBusiness}
                          onChange={(e) => setIsBusiness(e.target.checked)}
                          className="h-4 w-4 rounded border-black text-black focus:ring-black accent-black cursor-pointer"
                        />
                        <label htmlFor="isBusiness" className="text-sm font-semibold text-gray-700 cursor-pointer select-none">
                          I am registering as a business
                        </label>
                      </div>
                    )}

                    {authMode === "register" && isBusiness && (
                      <>
                        <div>
                          <label className="mb-1.5 block text-xs font-bold text-gray-500 uppercase">
                            Business Name
                          </label>
                          <input
                            type="text"
                            required
                            value={businessName}
                            onChange={(e) => setBusinessName(e.target.value)}
                            placeholder="Acme Corp"
                            className="w-full rounded-[5px] border-[1.5px] border-black bg-[#FAF8F3] px-4 py-3 text-[16px] font-bold text-black placeholder-gray-400 outline-none focus:ring-2 focus:ring-[#25784C] transition"
                          />
                        </div>

                        <div>
                          <label className="mb-1.5 block text-xs font-bold text-gray-500 uppercase">
                            GSTIN (optional)
                          </label>
                          <input
                            type="text"
                            value={gstin}
                            onChange={(e) => setGstin(e.target.value)}
                            placeholder="22AAAAA0000A1Z5"
                            className="w-full rounded-[5px] border-[1.5px] border-black bg-[#FAF8F3] px-4 py-3 text-[16px] font-bold text-black placeholder-gray-400 outline-none focus:ring-2 focus:ring-[#25784C] transition"
                          />
                        </div>
                      </>
                    )}

                    <div className="mb-4">
                      <div className="flex justify-between items-center mb-1.5">
                        <label className="text-xs font-bold text-gray-500 uppercase">
                          Password
                        </label>
                        {authMode === "login" && (
                          <Link href="/forgot-password" className="text-xs font-bold text-[#25784C] hover:underline">
                            Forgot Password?
                          </Link>
                        )}
                      </div>
                      <div className="relative">
                        <input
                          type={showPassword ? "text" : "password"}
                          required
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Min. 8 characters"
                          className="w-full rounded-[5px] border-[1.5px] border-black bg-[#FAF8F3] px-4 py-3 text-[16px] font-bold text-black placeholder-gray-400 outline-none focus:ring-2 focus:ring-[#25784C] transition"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-black transition"
                        >
                          {showPassword ? (
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>
                          ) : (
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"/></svg>
                          )}
                        </button>
                      </div>
                    </div>

                    {authMode === "register" && (
                      <div className="mb-4">
                        <label className="mb-1.5 block text-xs font-bold text-gray-500 uppercase">
                          Confirm Password
                        </label>
                        <div className="relative">
                          <input
                            type={showConfirmPassword ? "text" : "password"}
                            required
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            placeholder="Repeat password"
                            className="w-full rounded-[5px] border-[1.5px] border-black bg-[#FAF8F3] px-4 py-3 text-[16px] font-bold text-black placeholder-gray-400 outline-none focus:ring-2 focus:ring-[#25784C] transition"
                          />
                          <button
                            type="button"
                            onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-black transition"
                          >
                            {showConfirmPassword ? (
                              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>
                            ) : (
                              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"/></svg>
                            )}
                          </button>
                        </div>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={authSubmitting}
                      className="w-full rounded-[30px] bg-[#25784C] px-6 py-3.5 font-bold text-white border-[1.5px] border-black hover:opacity-90 active:translate-y-[1px] disabled:opacity-60 transition text-[18px]"
                    >
                      {authSubmitting
                        ? "Please wait..."
                        : authMode === "login"
                        ? "Sign In"
                        : "Create Account"}
                    </button>
                  </form>
                </div>
              ) : (
                /* Checkout Summary Card (if logged in) */
                <div className="w-full max-w-[546px] bg-white/85 backdrop-blur-xl border border-white/40 shadow-lg rounded-[5px] p-6 space-y-6 ml-auto">
                  {/* Title */}
                  <h2 
                    className="text-[40px] font-semibold text-[#2B4D0E] leading-none mb-2"
                    style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}
                  >
                    Summary
                  </h2>

                  {/* Total Items pill */}
                  <div className="w-full h-[47px] rounded-[30px] bg-[#FAF8F3] px-6 flex items-center justify-between ">
                    <span className="text-[24px] text-[#444444]" style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}>Total Items</span>
                    <span className="text-[24px] font-semibold text-black" style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}>
                      {items.reduce((sum, item) => sum + item.quantity, 0) < 10 ? `0${items.reduce((sum, item) => sum + item.quantity, 0)}` : items.reduce((sum, item) => sum + item.quantity, 0)} items
                    </span>
                  </div>

                  {/* Sub Total pill */}
                  <div className="w-full h-[47px] rounded-[30px] bg-[#FAF8F3] px-6 flex items-center justify-between ">
                    <span className="text-[24px] text-[#444444]" style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}>Sub Total</span>
                    <span className="text-[24px] font-semibold text-black" style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}>₹{subtotal.toFixed(0)}</span>
                  </div>

                  {/* Est. Delivery / Free Delivery pill (matching app UX) */}
                  {(() => {
                    const activeAddress = addresses.find((a) => a.id === selectedAddressId);
                    const pin = (activeAddress?.postal_code || addrPostalCode || "").replace(/\D/g, "");
                    let fee = 39;
                    if (pin && pin.length >= 3) {
                      const prefix3 = pin.substring(0, 3);
                      const prefix2 = pin.substring(0, 2);
                      if (["18", "19", "78", "79", "74", "68"].includes(prefix2)) fee = 69;
                      else if (["12", "13", "14", "15", "16", "17", "20", "21", "22", "23", "24", "25", "26", "27", "28", "30", "31", "32", "33", "34"].includes(prefix2)) fee = 49;
                      else if (prefix2 === "11" || ["121", "122", "201"].includes(prefix3)) fee = 39;
                      else fee = 59;
                    }

                    return (
                      <>
                        <div className="w-full h-[47px] rounded-[30px] bg-[#FAF8F3] px-6 flex items-center justify-between">
                          <span className="text-[24px] text-[#444444]" style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}>Est. Delivery</span>
                          <div className="flex items-center gap-2">
                            <span className="text-[24px] font-semibold text-gray-400 line-through" style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}>₹{fee}</span>
                            <span className="text-[24px] font-bold text-[#25784C]" style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}>FREE</span>
                          </div>
                        </div>
                        <div className="w-full h-[47px] rounded-[30px] bg-[#FAF8F3] px-6 flex items-center justify-between">
                          <span className="text-[24px] text-[#444444]" style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}>Free Delivery Discount</span>
                          <span className="text-[24px] font-semibold text-[#25784C]" style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}>-₹{fee}</span>
                        </div>
                        <div className="w-full bg-[#E8F5E9] border border-[#A5D6A7] rounded-[15px] p-2.5 text-center">
                          <span className="text-[14px] font-semibold text-[#2E7D32]" style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}>
                            🎉 You are eligible for Free Delivery on this order!
                          </span>
                        </div>
                      </>
                    );
                  })()}

                  {/* Discount pill */}
                  <div className="w-full min-h-[47px] rounded-[30px] bg-[#FAF8F3] px-6 py-2 flex flex-col justify-center">
                    <div className="flex items-center justify-between w-full">
                      <span className="text-[24px] text-[#444444]" style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}>Discount</span>
                      <span className="text-[24px] font-semibold text-green-600" style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}>-₹{discountAmount.toFixed(0)}</span>
                    </div>
                  </div>

                  {/* Dashed Line */}
                  <div className="border-t-[1.5px] border-dashed border-black my-4" />

                  {/* Green Points Wallet Balance & Redemption Toggle */}
                  {greenPointsBalance > 0 && (
                    <div className="w-full bg-[#E7F3D0]/60 border border-[#25784C]/40 rounded-[20px] p-4 flex items-center justify-between shadow-xs">
                      <div className="flex flex-col">
                        <span className="text-[16px] font-bold text-[#25784C] flex items-center gap-1.5" style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}>
                          🌱 Green Points Wallet
                        </span>
                        <span className="text-[13px] text-gray-700" style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}>
                          Balance: <strong>{greenPointsBalance} Points</strong> (₹{greenPointsBalance})
                        </span>
                      </div>
                      <label className="flex items-center cursor-pointer select-none gap-2 bg-white px-3 py-1.5 rounded-[15px] border border-[#25784C]">
                        <input
                          type="checkbox"
                          checked={useGreenPoints}
                          onChange={(e) => setUseGreenPoints(e.target.checked)}
                          className="w-4 h-4 accent-[#25784C] cursor-pointer"
                        />
                        <span className="text-[14px] font-bold text-[#25784C]" style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}>
                          {useGreenPoints ? "Applied" : "Use Points"}
                        </span>
                      </label>
                    </div>
                  )}

                  {/* Final Payment pill */}
                  <div className="w-full h-[47px] rounded-[30px] bg-[#FAF8F3] px-6 flex items-center justify-between ">
                    <span className="text-[24px] text-[#444444]" style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}>Final Payment</span>
                    <span className="text-[24px] font-semibold text-black" style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}>
                      ₹{(() => {
                        const netBeforePoints = Math.max(0, subtotal - discountAmount);
                        const pointsDiscount = useGreenPoints ? Math.min(greenPointsBalance, netBeforePoints) : 0;
                        return Math.max(0, netBeforePoints - pointsDiscount).toFixed(0);
                      })()}
                    </span>
                  </div>

                  {/* Cashback Earning Info Banner */}
                  <div className="w-full bg-[#FAF8F3] rounded-[15px] p-3 text-center border border-black/10">
                    <span className="text-[14px] font-medium text-[#2B4D0E]" style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}>
                      🎁 You earn <strong className="text-[#25784C] font-bold">₹{Math.floor((subtotal - discountAmount) / 100) * 5} Cashback ({Math.floor((subtotal - discountAmount) / 100) * 5} Green Points)</strong> on this order!
                    </span>
                  </div>

                  {/* Agent Code Toggle Section */}
                  <div className="w-full bg-[#FAF8F3] rounded-[20px] p-4 border border-black/10 flex flex-col gap-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-xl">🏷️</span>
                        <span className="text-[16px] font-bold text-black" style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}>
                          Have an Agent Code?
                        </span>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input
                          type="checkbox"
                          checked={showAgentCodeInput || Boolean(cart?.agent_code)}
                          onChange={(e) => {
                            setShowAgentCodeInput(e.target.checked);
                            if (e.target.checked && !cart?.agent_code) {
                              handleApplyAgentCode("");
                            } else if (!e.target.checked && cart?.agent_code) {
                              handleRemoveAgentCode();
                            }
                          }}
                          className="sr-only peer"
                        />
                        <div className="w-11 h-6 bg-gray-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#25784C]"></div>
                      </label>
                    </div>

                    {(showAgentCodeInput || Boolean(cart?.agent_code)) && (
                      <div className="mt-1 pt-3 border-t border-black/10">
                        {cart?.agent_code ? (
                          <div className="flex items-center justify-between bg-[#E8F5E9] px-4 py-2.5 rounded-[15px] border border-[#A5D6A7]">
                            <div className="flex items-center gap-2">
                              <span className="text-[#2E7D32] font-bold text-[16px]">
                                Code: {cart.agent_code}
                              </span>
                              <span className="text-xs bg-[#2E7D32] text-white px-2 py-0.5 rounded-full font-medium">Applied</span>
                            </div>
                            <button
                              type="button"
                              onClick={handleRemoveAgentCode}
                              disabled={applyingAgentCode}
                              className="text-red-600 hover:text-red-800 text-[14px] font-semibold underline disabled:opacity-50"
                            >
                              Remove
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-2">
                            <input
                              type="text"
                              value={agentCodeInput}
                              onChange={(e) => setAgentCodeInput(e.target.value.toUpperCase())}
                              placeholder="e.g. SA001"
                              className="bg-white border border-gray-300 rounded-[15px] px-4 py-2 text-[16px] font-bold text-black placeholder-gray-400 w-full outline-none focus:border-[#25784C]"
                              style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}
                              disabled={applyingAgentCode}
                            />
                            <button
                              type="button"
                              onClick={() => handleApplyAgentCode()}
                              disabled={applyingAgentCode}
                              className="px-5 py-2 rounded-[15px] bg-[#25784C] text-white font-semibold text-[15px] flex items-center justify-center hover:bg-[#1E603C] transition disabled:opacity-50 whitespace-nowrap"
                            >
                              Apply
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Promo Code Input */}
                  {!cart?.coupon ? (
                    <div className="w-full h-[64px] rounded-[30px] bg-[#FAF8F3] pl-6 pr-2 flex items-center justify-between ">
                      <input
                        type="text"
                        value={promoCode}
                        onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                        placeholder="Enter Promo Code"
                        className="bg-transparent border-none outline-none text-[24px] font-bold text-black placeholder-gray-400 w-[60%]"
                        style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}
                        disabled={applyingCoupon}
                      />
                      <button 
                        type="button"
                        onClick={handleApplyCoupon}
                        disabled={applyingCoupon || !promoCode.trim()}
                        className="w-[111px] h-[48px] rounded-[30px] bg-[#C7E08E] text-black font-semibold text-[24px] flex items-center justify-center hover:scale-105 active:scale-95 transition disabled:opacity-50"
                        style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}
                      >
                        Apply
                      </button>
                    </div>
                  ) : (
                    <div className="w-full h-[64px] rounded-[30px] bg-[#E7F3D0] border-2 border-[#25784C] pl-6 pr-4 flex items-center justify-between">
                      <div className="flex flex-col">
                        <span className="text-[18px] font-bold text-[#25784C] leading-none mb-1">Coupon Applied</span>
                        <span className="text-[16px] font-mono font-medium text-black">{cart.coupon.code}</span>
                      </div>
                      <button 
                        type="button"
                        onClick={handleRemoveCoupon}
                        disabled={applyingCoupon}
                        className="text-[16px] font-semibold text-red-600 hover:text-red-800 underline disabled:opacity-50"
                      >
                        Remove
                      </button>
                    </div>
                  )}

                  {/* Available Coupons Selection */}
                  {availableCoupons.length > 0 && !cart?.coupon && (
                    <div className="w-full mt-3 bg-[#FAF8F3] rounded-[20px] p-4 border border-black/10">
                      <span className="text-[16px] font-bold text-[#2B4D0E] mb-2 block" style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}>
                        Available Offers & Coupons
                      </span>
                      <div className="flex flex-col gap-2 max-h-[160px] overflow-y-auto pr-1">
                        {availableCoupons.map((c) => (
                          <div 
                            key={c.id} 
                            className="w-full bg-white border border-[#25784C]/30 rounded-[15px] p-3 flex items-center justify-between hover:border-[#25784C] transition"
                          >
                            <div className="flex flex-col">
                              <span className="text-[15px] font-bold text-[#25784C] font-mono">{c.code}</span>
                              <span className="text-[13px] text-gray-600" style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}>
                                Get {parseFloat(c.discount_percentage)}% OFF {c.product ? `on ${c.product.name}` : "on order"}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setPromoCode(c.code);
                                applyCouponToCart(c.code);
                              }}
                              disabled={applyingCoupon}
                              className="px-3 py-1 bg-[#25784C] text-white text-[13px] font-bold rounded-[15px] hover:bg-[#1f633e] transition disabled:opacity-50"
                              style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}
                            >
                              Apply
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Dashed Line */}
                  <div className="border-t-[1.5px] border-dashed border-black my-4" />

                  {/* WhatsApp: optional marketing opt-in + order-update notice */}
                  <div className="w-full bg-[#FAF8F3] rounded-[20px] p-4 border border-black/10 flex flex-col gap-2">
                    <label className="flex items-start gap-2.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={whatsappOptIn}
                        onChange={(e) => setWhatsappOptIn(e.target.checked)}
                        className="mt-1 w-4 h-4 shrink-0 accent-[#25784C] cursor-pointer"
                      />
                      <span className="text-[15px] font-semibold text-black" style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}>
                        Send me offers and reorder reminders on WhatsApp
                      </span>
                    </label>
                    <p className="text-[13px] text-gray-600 pl-[26px]" style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}>
                      Order updates will be sent on WhatsApp to your delivery number.
                    </p>
                  </div>

                  {checkoutError && (
                    <div className="rounded-[5px] bg-red-50 border border-red-500 px-4 py-3 text-sm text-red-600">
                      {checkoutError}
                    </div>
                  )}

                  {/* Checkout Button */}
                  <button
                    onClick={handleCheckout}
                    disabled={checkoutSubmitting || addresses.length === 0}
                    className="w-full h-[47px] rounded-[30px] bg-[#25784C] text-white font-semibold text-[24px] flex items-center justify-center hover:opacity-95 transition disabled:opacity-50 active:translate-y-[1px] "
                    style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}
                  >
                    {checkoutSubmitting ? "Placing Order..." : "CHECKOUT"}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </main>
    </>
  );
}
