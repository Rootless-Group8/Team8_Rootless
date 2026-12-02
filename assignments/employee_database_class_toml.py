import json
import os
import tomllib  # standard library in Python 3.11+ (reading TOML)

FIELDS = ("first_name", "last_name", "birthdate", "hire_date", "job_title")


class EmployeeDatabase:
    def __init__(self, FILE_PATH="employee_records_DB.toml"):
        """Initialize by ensuring the TOML file exists."""
        self.FILE_PATH = FILE_PATH
        if not os.path.exists(self.FILE_PATH):
            self._write_toml([])  # Start with an empty record list

    def _read_toml(self):
        """Read and return the list of employee records from the TOML file."""
        with open(self.FILE_PATH, "rb") as file:
            return tomllib.load(file).get("employees", [])

    def _write_toml(self, employees):
        """Write the employee records to the TOML file as [[employees]] tables.

        tomllib can only read TOML, so the (very simple, flat) records are
        written by hand. json.dumps produces a valid TOML basic string, which
        keeps quotes, backslashes and unicode safe without a third-party package.
        """
        lines = []
        for emp in employees:
            lines.append("[[employees]]")
            lines.append(f"id = {int(emp['id'])}")
            for key in FIELDS:
                lines.append(f"{key} = {json.dumps(str(emp[key]), ensure_ascii=False)}")
            lines.append("")
        with open(self.FILE_PATH, "w", encoding="utf-8") as file:
            file.write("\n".join(lines))

    def insert_employee(self, first_name, last_name, birthdate, hire_date, job_title):
        """Insert a new employee into the TOML file."""
        employees = self._read_toml()
        employee_id = len(employees) + 1  # Auto-increment ID
        employees.append({
            "id": employee_id,
            "first_name": first_name,
            "last_name": last_name,
            "birthdate": birthdate,
            "hire_date": hire_date,
            "job_title": job_title
        })
        self._write_toml(employees)

    def get_employee(self, first_name, last_name):
        """Retrieve a specific employee by name."""
        for emp in self._read_toml():
            if emp["first_name"] == first_name and emp["last_name"] == last_name:
                return \
                    f"ID: {emp['id']}, Name: {emp['first_name']} {emp['last_name']}, " \
                    f"Birthdate: {emp['birthdate']}, Hire Date: {emp['hire_date']}, " \
                    f"Job Title: {emp['job_title']}"
        return None  # Employee not found

    def get_all_employees(self):
        """Retrieve all employees."""
        return self._read_toml()
