import { auth, db } from "./firebase.js";

import {
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    sendPasswordResetEmail,
    signOut,
    setPersistence,
    browserLocalPersistence,
    browserSessionPersistence,
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import {
    doc,
    setDoc,
    getDoc,
    updateDoc,
    collection,
    query,
    where,
    onSnapshot,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const message = document.getElementById("riderMessage");


// ==================================================
// HELPER: GET THE DATE IN LAGOS (YYYY-MM-DD)
// ==================================================

function getLagosDate(value = new Date()) {
    if (!value) return "";

    let date;

    if (typeof value.toDate === "function") {
        date = value.toDate();
    } else if (value instanceof Date) {
        date = value;
    } else {
        date = new Date(value);
    }

    if (Number.isNaN(date.getTime())) return "";

    const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Africa/Lagos",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).formatToParts(date);

    const year = parts.find(part => part.type === "year").value;
    const month = parts.find(part => part.type === "month").value;
    const day = parts.find(part => part.type === "day").value;

    return `${year}-${month}-${day}`;
}


// ==================================================
// RIDER REGISTRATION AND LOGIN PAGE
// ==================================================

if (document.getElementById("riderRegisterForm")) {
    const registerSection = document.getElementById("registerSection");
    const loginSection = document.getElementById("loginSection");

    const showLogin = document.getElementById("showLogin");
    const bottomShowLogin = document.getElementById("bottomShowLogin");
    const showRegister = document.getElementById("showRegister");

    if (showLogin) {
        showLogin.addEventListener("click", event => {
            event.preventDefault();
            registerSection.style.display = "none";
            loginSection.style.display = "block";
            if (message) message.textContent = "";
        });
    }

    if (bottomShowLogin) {
        bottomShowLogin.addEventListener("click", event => {
            event.preventDefault();
            registerSection.style.display = "none";
            loginSection.style.display = "block";
            if (message) message.textContent = "";
        });
    }

    if (showRegister) {
        showRegister.addEventListener("click", event => {
            event.preventDefault();
            loginSection.style.display = "none";
            registerSection.style.display = "block";
            if (message) message.textContent = "";
        });
    }

    // RIDER REGISTRATION
    document.getElementById("riderRegisterForm").addEventListener("submit", async event => {
        event.preventDefault();

        const form = event.target;

        const name = document.getElementById("riderName").value.trim();
        const email = document.getElementById("riderEmail").value.trim().toLowerCase();
        const phone = document.getElementById("riderPhone").value.trim();
        const password = document.getElementById("riderPassword").value;
        const address = document.getElementById("riderAddress").value.trim();
        const bikeNumber = document.getElementById("bikeNumber").value.trim();
        const vehicleType = document.getElementById("riderVehicleType").value;

        const accountName = document.getElementById("riderAccountName").value.trim();
        const accountNumber = document.getElementById("riderAccountNumber").value.trim();
        const bankName = document.getElementById("riderBank").value;

        if (!email.endsWith("@gmail.com")) {
            message.textContent = "Please use a Gmail address.";
            return;
        }

        if (!vehicleType) {
            message.textContent = "Please select your vehicle type.";
            return;
        }

        if (vehicleType === "Motorcycle" && !bikeNumber) {
            message.textContent = "Please enter your motorcycle registration number.";
            return;
        }

        if (!/^\d{10}$/.test(accountNumber)) {
            message.textContent = "Please enter a valid 10-digit bank account number.";
            return;
        }

        if (password.length < 6) {
            message.textContent = "Your password must contain at least 6 characters.";
            return;
        }

        try {
            message.textContent = "Submitting your application...";

            const result = await createUserWithEmailAndPassword(
                auth,
                email,
                password
            );

            await setDoc(doc(db, "riders", result.user.uid), {
                name,
                email,
                phone,
                address,
                vehicleType,
                bikeNumber,
                accountName,
                accountNumber,
                bankName,
                status: "pending",
                createdAt: serverTimestamp()
            });

            await signOut(auth);
            form.reset();

            message.textContent =
                "Application submitted successfully! Please wait for admin approval before logging in.";

        } catch (error) {
            message.textContent = "Registration failed: " + error.message;
        }
    });

    // RIDER FORGOT PASSWORD
    const forgotPasswordButton = document.getElementById("riderForgotPassword");

    if (forgotPasswordButton) {
        forgotPasswordButton.addEventListener("click", async event => {
            event.preventDefault();

            const email = document.getElementById("loginEmail").value.trim().toLowerCase();

            if (!email) {
                message.textContent = "Enter your Gmail address first.";
                return;
            }

            try {
                await sendPasswordResetEmail(auth, email);
                message.textContent = "Password reset email sent! Check your Gmail inbox.";
            } catch (error) {
                message.textContent = "Could not send reset email: " + error.message;
            }
        });
    }

    // RIDER LOGIN
    document.getElementById("riderLoginForm").addEventListener("submit", async event => {
        event.preventDefault();

        const email = document.getElementById("loginEmail").value.trim().toLowerCase();
        const password = document.getElementById("loginPassword").value;
        const rememberMe = document.getElementById("riderRememberMe").checked;

        try {
            message.textContent = "Checking your account...";

            await setPersistence(
                auth,
                rememberMe ? browserLocalPersistence : browserSessionPersistence
            );

            const result = await signInWithEmailAndPassword(auth, email, password);

            const riderRef = doc(db, "riders", result.user.uid);
            const riderSnap = await getDoc(riderRef);

            if (!riderSnap.exists()) {
                message.textContent = "Rider account not found.";
                await signOut(auth);
                return;
            }

            if (riderSnap.data().status !== "approved") {
                message.textContent = "Your application is still awaiting admin approval.";
                await signOut(auth);
                return;
            }

            // RIDER SESSION LASTS FIVE HOURS
            const expiresAt = Date.now() + (5 * 60 * 60 * 1000);
            localStorage.setItem("tastyHavenRiderExpiresAt", String(expiresAt));

            window.location.href = "rider-dashboard.html";

        } catch (error) {
            message.textContent = error.message;
        }
    });
}


// ==================================================
// RIDER DASHBOARD
// ==================================================

if (document.getElementById("availableDeliveries")) {
    const dashboardMessage = document.getElementById("dashboardMessage");

    const availableBox = document.getElementById("availableDeliveries");
    const activeBox = document.getElementById("myDeliveries");
    const historyBox = document.getElementById("deliveryHistory");

    let riderExpiryTimer = null;
    let midnightResetTimer = null;

    // RELOAD THE DASHBOARD AT THE NEXT MIDNIGHT IN LAGOS
    function scheduleMidnightReset() {
        clearTimeout(midnightResetTimer);

        const now = new Date();

        const lagosParts = new Intl.DateTimeFormat("en-GB", {
            timeZone: "Africa/Lagos",
            year: "numeric",
            month: "2-digit",
            day: "2-digit"
        }).formatToParts(now);

        const year = Number(lagosParts.find(part => part.type === "year").value);
        const month = Number(lagosParts.find(part => part.type === "month").value);
        const day = Number(lagosParts.find(part => part.type === "day").value);

        const nextLagosMidnightUtc =
            Date.UTC(year, month - 1, day + 1, 0, 0, 0) - (60 * 60 * 1000);

        const delay = Math.max(1000, nextLagosMidnightUtc - Date.now());

        midnightResetTimer = setTimeout(() => {
            window.location.reload();
        }, delay);
    }

    scheduleMidnightReset();

    // RIDER LOGOUT
    const logoutButton = document.getElementById("riderLogout");

    if (logoutButton) {
        logoutButton.addEventListener("click", async () => {
            try {
                clearTimeout(riderExpiryTimer);
                localStorage.removeItem("tastyHavenRiderExpiresAt");
                await signOut(auth);
                window.location.href = "rider.html";
            } catch (error) {
                dashboardMessage.textContent = "Logout failed: " + error.message;
            }
        });
    }

    onAuthStateChanged(auth, async user => {
        if (!user) {
            window.location.href = "rider.html";
            return;
        }

        // CHECK THE FIVE-HOUR SESSION
        const expiresAt = Number(
            localStorage.getItem("tastyHavenRiderExpiresAt")
        );

        if (!expiresAt || Date.now() >= expiresAt) {
            localStorage.removeItem("tastyHavenRiderExpiresAt");
            await signOut(auth);
            window.location.href = "rider.html";
            return;
        }

        // AUTOMATIC LOGOUT WHEN THE FIVE-HOUR SESSION ENDS
        clearTimeout(riderExpiryTimer);

        riderExpiryTimer = setTimeout(async () => {
            localStorage.removeItem("tastyHavenRiderExpiresAt");
            await signOut(auth);
            window.location.href = "rider.html";
        }, expiresAt - Date.now());

        try {
            const riderRef = doc(db, "riders", user.uid);
            const riderSnap = await getDoc(riderRef);

            if (!riderSnap.exists() || riderSnap.data().status !== "approved") {
                localStorage.removeItem("tastyHavenRiderExpiresAt");
                await signOut(auth);
                window.location.href = "rider.html";
                return;
            }

            document.getElementById("riderName").textContent =
                riderSnap.data().name || "Rider";

            dashboardMessage.textContent = "Loading your deliveries...";

            // ONLY LOAD ORDERS ASSIGNED TO THIS RIDER
            const riderOrdersQuery = query(
                collection(db, "orders"),
                where("riderUid", "==", user.uid)
            );

            let checkedOutAt = riderSnap.data().checkedOutAt || null;

            // LISTEN FOR ASSIGNED ORDERS
            onSnapshot(
                riderOrdersQuery,
                snapshot => {
                    availableBox.textContent =
                        "New deliveries will appear here when the admin assigns them to you.";

                    activeBox.innerHTML = "";
                    historyBox.innerHTML = "";

                    let activeCount = 0;
                    let completedCount = 0;
                    let totalEarnings = 0;

                    let todayDeliveries = 0;
                    let todayEarnings = 0;

                    const todayCustomers = new Set();
                    const today = getLagosDate(new Date());

                    snapshot.forEach(orderDoc => {
                        const order = orderDoc.data();

                        const status = order.status || "Pending";
                        const completed = ["Delivered", "Collected"].includes(status);

                        const card = document.createElement("div");
                        card.className = "stat-card";

                        const heading = document.createElement("h3");
                        heading.textContent = "Order #" + orderDoc.id;

                        const statusText = document.createElement("p");
                        statusText.textContent = "Status: " + status;

                        const totalText = document.createElement("p");
                        totalText.textContent =
                            "Order Total: ₦" + Number(order.total || 0).toLocaleString();

                        const addressText = document.createElement("p");
                        addressText.textContent =
                            "Delivery Address: " +
                            (order.customerAddress || "Address not provided");

                        card.append(heading, statusText, totalText, addressText);

                        if (completed) {
                            completedCount++;

                            if (status === "Delivered") {
                                totalEarnings += Number(order.riderEarning || 0);

                                const deliveryDate = getLagosDate(order.deliveredAt);

                                if (deliveryDate === today) {
                                    todayDeliveries++;
                                    todayEarnings += Number(order.riderEarning || 0);

                                    if (order.customerUid) {
                                        todayCustomers.add(order.customerUid);
                                    }
                                }
                            }

                            // KEEP DELIVERED ORDERS VISIBLE FOR 15 MINUTES
                            if (status === "Delivered" && order.deliveredAt) {
                                const deliveredTime =
                                    typeof order.deliveredAt.toMillis === "function"
                                        ? order.deliveredAt.toMillis()
                                        : new Date(order.deliveredAt).getTime();

                                const fifteenMinutes = 15 * 60 * 1000;

                                const remainingTime =
                                    fifteenMinutes - (Date.now() - deliveredTime);

                                if (remainingTime > 0) {
                                    historyBox.appendChild(card);

                                    setTimeout(() => {
                                        card.remove();
                                    }, remainingTime);
                                }
                            } else {
                                historyBox.appendChild(card);
                            }

                        } else {
                            activeCount++;

                            const deliverButton = document.createElement("button");
                            deliverButton.textContent = "MARK AS DELIVERED";

                            deliverButton.addEventListener("click", async () => {
                                if (!confirm("Have you delivered this order?")) {
                                    return;
                                }

                                deliverButton.disabled = true;
                                deliverButton.textContent = "UPDATING...";

                                try {
                                    await updateDoc(doc(db, "orders", orderDoc.id), {
                                        status: "Delivered",
                                        deliveredAt: serverTimestamp()
                                    });

                                    alert("Order marked as delivered!");

                                } catch (error) {
                                    deliverButton.disabled = false;
                                    deliverButton.textContent = "MARK AS DELIVERED";

                                    alert("Could not update delivery: " + error.message);
                                }
                            });

                            card.appendChild(deliverButton);
                            activeBox.appendChild(card);
                        }
                    });

                    // UPDATE MAIN DASHBOARD FIGURES
                    document.getElementById("availableCount").textContent = "0";
                    document.getElementById("activeCount").textContent = activeCount;
                    document.getElementById("completedCount").textContent = completedCount;

                    document.getElementById("totalEarnings").textContent =
                        "₦" + totalEarnings.toLocaleString();

                    // UPDATE TODAY'S FIGURES
                    document.getElementById("todayDeliveries").textContent =
                        todayDeliveries;

                    document.getElementById("todayCustomers").textContent =
                        todayCustomers.size;

                    document.getElementById("todayEarnings").textContent =
                        "₦" + todayEarnings.toLocaleString();

                    // ==================================
                    // DAILY CHECKOUT
                    // ==================================

                    const checkoutButton =
                        document.getElementById("checkoutButton");

                    const checkoutStatus =
                        document.getElementById("checkoutStatus");

                    const checkedOutToday =
                        checkedOutAt &&
                        getLagosDate(checkedOutAt) === today;

                    if (checkedOutToday) {
                        checkoutStatus.textContent =
                            "You have checked out for today.";

                        checkoutButton.textContent = "CHECKED OUT FOR TODAY";
                        checkoutButton.disabled = true;

                    } else if (activeCount > 0) {
                        checkoutStatus.textContent =
                            "Complete your assigned deliveries before checking out.";

                        checkoutButton.textContent =
                            "FINISH DELIVERIES BEFORE CHECKOUT";

                        checkoutButton.disabled = true;

                    } else {
                        checkoutStatus.textContent =
                            "You are currently on duty.";

                        checkoutButton.textContent = "CHECK OUT FOR TODAY";
                        checkoutButton.disabled = false;
                    }

                    // ONE CHECKOUT HANDLER
                    checkoutButton.onclick = async () => {
                        if (checkoutButton.disabled) return;

                        if (activeCount > 0) {
                            alert("Please complete all your assigned deliveries first.");
                            return;
                        }

                        if (!confirm("Are you sure you want to check out for today?")) {
                            return;
                        }

                        checkoutButton.disabled = true;
                        checkoutButton.textContent = "CHECKING OUT...";
                        checkoutStatus.textContent = "Saving your checkout...";

                        try {
                            await updateDoc(riderRef, {
                                checkedOutAt: serverTimestamp()
                            });

                            const updatedRiderSnap = await getDoc(riderRef);

                            if (!updatedRiderSnap.exists()) {
                                throw new Error("Rider account could not be found.");
                            }

                            checkedOutAt =
                                updatedRiderSnap.data().checkedOutAt || new Date();

                            checkoutStatus.textContent =
                                "You have checked out for today.";

                            checkoutButton.textContent =
                                "CHECKED OUT FOR TODAY";

                            checkoutButton.disabled = true;

                            alert("You have successfully checked out for today!");

                        } catch (error) {
                            checkoutButton.disabled = false;
                            checkoutButton.textContent = "CHECK OUT FOR TODAY";

                            checkoutStatus.textContent =
                                "Checkout could not be completed. Please try again.";

                            alert("Checkout failed: " + error.message);
                        }
                    };

                    dashboardMessage.textContent = "";
                },
                error => {
                    dashboardMessage.textContent =
                        "Could not load deliveries: " + error.message;
                }
            );

        } catch (error) {
            dashboardMessage.textContent = error.message;
        }
    });
}