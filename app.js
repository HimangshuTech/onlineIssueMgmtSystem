//  Updated version with user_id relationship in issue table

const express = require("express");
const app = express();
const mysql = require("./connection").con;
const bcrypt = require("bcrypt");
require("dotenv").config();
const port = process.env.PORT || 3000;

// Configuration
app.set("view engine", "hbs");
app.set("views", "./view");
app.use(express.static(__dirname + "/public"));
const hbs = require("hbs");

hbs.registerHelper("eq", function (a, b) {
  return a === b;
});

const session = require("express-session");
app.use(
  session({
    secret: "your_secret_key",
    resave: false,
    saveUninitialized: true,
  })
);

app.use(express.urlencoded({ extended: true }));

function isAuthenticated(req, res, next) {
  if (req.session.user) {
    return next();
  }
  res.redirect("/login");
}

const nodemailer = require("nodemailer");
const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: "anontech8822@gmail.com",
    pass: "duzi oaej jzru becj",
  },
});

// Routes
app.get("/", (req, res) => {
  res.render("index");
});

app.get("/signup", (req, res) => {
  res.render("signup");
});

app.get("/login", (req, res) => {
  res.render("login");
});

app.get("/issue_form", isAuthenticated, (req, res) => {
  res.render("issue_form");
});

app.get("/issue_table", isAuthenticated, (req, res) => {
  res.render("issue_table");
});

app.post("/signupUser", (req, res) => {
  const { Id, name, email, password, cpassword, role } = req.body;

  if (password != cpassword) {
    return res.render("signup", { passmesg: true });
  }

  let qry = "SELECT * FROM user_informations WHERE name=? AND email=?";
  mysql.query(qry, [name, email], (err, results) => {
    if (err) throw err;

    if (results.length > 0) {
      return res.render("signup", { checkmesg: true });
    } else {
      bcrypt.hash(password, 10, (err, hashedPassword) => {
        if (err) throw err;

        let qry2 =
          "INSERT INTO user_informations VALUES (?, ?, ?, ?, ?)";
        mysql.query(
          qry2,
          [Id, name, email, hashedPassword, role],
          (err, results) => {
            if (err) throw err;
            else {
              transporter.sendMail(
                {
                  from: "anontech8822@gmail.com",
                  to: email,
                  subject: "Welcome to Online Issue Management System",
                  text: `Hi ${name}, your account has been successfully created.`,
                },
                (err, info) => {
                  if (err) console.log("Signup Email Error:", err);
                  else console.log("Signup Email sent:", info.response);
                }
              );

              res.render("signup", { signupSuccess: true });

            }
          }
        );
      });
    }
  });
});

app.post("/login", (req, res) => {
  const { name, cpassword } = req.body;

  mysql.query(
    "SELECT * FROM user_informations WHERE name = ?",
    [name],
    (err, result) => {
      if (err) return res.send("Database error");

      if (result.length === 0) {
        return res.render("login", { checkmsg: true });
      }

      const hashedPassword = result[0].cpassword;
      const email = result[0].email;
      const role = result[0].role;
      const Id = result[0].Id; // Get user id for linking

      bcrypt.compare(cpassword, hashedPassword, (err, isMatch) => {
        if (err) return res.send("Error verifying password");

        if (!isMatch) {
          return res.render("login", { passmesg: true });
        }

        // Save user details in session including Id
        req.session.user = { Id, name, email, role };

        if (role === "user") {
          // Ask DB: does this user have ANY issue with status 'pending' ?
          // Using LOWER(...) in SQL makes the comparison case-insensitive.
          mysql.query(
            "SELECT COUNT(*) AS pendingCount FROM issues WHERE user_id = ? AND LOWER(TRIM(status)) = 'pending'",
            [Id],
            (err2, countResult) => {
              if (err2) return res.send("Error checking issue status");

              const pendingCount = countResult[0].pendingCount || 0;
              if (pendingCount > 0) {
                // user has at least one pending issue
                // return res.render("issue_table");
               return res.redirect("/user_error_list");
              } else {
                // no pending issues
                return res.render("login", { issue_form: true });
                // or: return res.redirect("/issue_form");
              }
            }
          );
        } else {
          return res.redirect("/user_error_list");
        }
      });
    }
  );
});


app.post("/userIssue", isAuthenticated, (req, res) => {
  const { id, department, subject, description } = req.body;
  const status = "Pending";

  const user = req.session.user; //  Get from session

  let qry = "SELECT * FROM issues WHERE user_id = ? AND department = ?";
  mysql.query(qry, [user.Id, department], (err, results) => {
    if (err) throw err;
    if (results.length > 0) {
      res.render("issue_form", { checkmesg: true });
    } else {
      //  Updated insert with user_id instead of storing name & email
      let qry2 =
        "INSERT INTO issues (username, email, department, subject, description, status, user_id) VALUES (?, ?, ?, ?, ?, ?, ?)";
      mysql.query(
        qry2,
        [user.name, user.email, department, subject, description, status, user.Id],
        (err, results) => {
          if (err) throw err;

          transporter.sendMail(
            {
              from: "anontech8822@gmail.com",
              to: user.email,
              subject: "Issue Submitted",
              text: `Hi ${user.name}, your issue has been submitted under department ${department} with subject "${subject}".`,
            },
            (err, info) => {
              if (err) console.log("Issue Email Error:", err);
              else console.log("Issue Email sent:", info.response);
            }
          );

          res.redirect("/user_error_list");
        }
      );
    }
  });
});

app.get("/user_error_list", isAuthenticated, (req, res) => {
  const userId = req.session.user?.Id;
  const role = req.session.user?.role;

  if (role === "user") {
    mysql.query("SELECT * FROM issues WHERE user_id = ?", [userId], (err, result) => {
      if (err) throw err;
      res.render("issue_table", { users: result });
    });
  } else {
    res.redirect("/admin_issues");
  }
});

// Display all issues for admin
app.get("/admin_issues", isAuthenticated, (req, res) => {
  const msg = req.query.msg || null;
  mysql.query("SELECT * FROM issues", (err, result) => {
    if (err) throw err;
    res.render("admin_issue_table", { users: result, msg });
  });
});


// Update issue status and send mail if resolved
// Update issue status and send mail if resolved
app.post("/update_status", isAuthenticated, (req, res) => {
  const { email, status } = req.body;
  const qry = "UPDATE issues SET status = ? WHERE email = ?";

  mysql.query(qry, [status, email], (err, result) => {
    if (err) throw err;

    if (status.toLowerCase() === "resolved") {
      const mailOptions = {
        from: process.env.EMAIL_USER,
        to: email,
        subject: "Your Issue Has Been Resolved",
        text: "Hello,\n\nYour issue has been resolved successfully. Thank you for staying with us!\n\nBest regards,\nSupport Team"
      };

      transporter.sendMail(mailOptions, (error, info) => {
        if (error) console.log("Error sending email:", error);
        else res.redirect("/admin_issues?msg=Issue+resolved+successfully");
      });
    } else {
      res.redirect("/admin_issues?msg=Status+updated");
    }
  });
});



app.get("/logout", (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      return res.send("Error logging out");
    }
    res.redirect("/");
  });
});

app.listen(port, (err) => {
  if (err) throw err;
  else console.log("Server is running at port %d", port);
});
