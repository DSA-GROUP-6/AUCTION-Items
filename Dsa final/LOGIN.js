function showRegister() {
    document.getElementById("container").classList.add("active");
}

// SWITCH TO LOGIN

function showLogin() {
    document.getElementById("container").classList.remove("active");
}

// SHOW / HIDE PASSWORD

function togglePassword(id, button) {

    const password = document.getElementById(id);

    if (password.type === "password") {
        password.type = "text";
        button.textContent = "Hide";
    } else {
        password.type = "password";
        button.textContent = "Show";
    }
}


// REGISTER ACCOUNT

document.getElementById("registerForm").addEventListener("submit", function(e) {

    e.preventDefault();

    let name = document.getElementById("regName").value.trim();
    let email = document.getElementById("regEmail").value.trim().toLowerCase();
    let password = document.getElementById("regPassword").value;
    let confirm = document.getElementById("confirmPassword").value;

    if (password !== confirm) {
        alert("Passwords do not match!");
        return;
    }

    let users = JSON.parse(localStorage.getItem("users")) || [];

    let existingUser = users.find(user => user.email === email);

    if (existingUser) {
        alert("Account already exists!");
        return;
    }

    let newUser = {
        id: Date.now(),
        name: name,
        email: email,
        password: password
    };

    users.push(newUser);

    localStorage.setItem("users", JSON.stringify(users));

    alert("Registration successful!");

    document.getElementById("registerForm").reset();

    showLogin();

});


// LOGIN ACCOUNT

document.getElementById("loginForm").addEventListener("submit", function(e) {

    e.preventDefault();

    let email = document.getElementById("loginEmail").value.trim().toLowerCase();
    let password = document.getElementById("loginPassword").value;

    let users = JSON.parse(localStorage.getItem("users")) || [];

    let account = users.find(user =>
        user.email === email &&
        user.password === password
    );

    if (account) {

        localStorage.setItem("currentUser", JSON.stringify({
            id: account.id,
            name: account.name,
            email: account.email
        }));

        alert("Welcome " + account.name + "!");

        window.location.href = "home.html";

    } else {

        alert("Invalid email or password!");

    }

});