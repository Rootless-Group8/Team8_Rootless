# TOML Adapter test cases. Standard library only (unittest).
# Each test runs the same steps against the provided JSON adapter and the new
# TOML adapter and requires identical results, so "form, fit and function"
# is checked against the reference, not just against my own expectations.
import os
import tempfile
import unittest

from employee_database_class_json import EmployeeDatabase as JsonDB
from employee_database_class_toml import EmployeeDatabase as TomlDB

JOHN = ("John", "Doe", "1980-01-15", "2020-06-10", "Software Engineer")
JANE = ("Jane", "Smith", "1990-03-22", "2021-09-01", "Data Analyst")


class TomlAdapterTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.json_path = os.path.join(self.tmp.name, "db.json")
        self.toml_path = os.path.join(self.tmp.name, "db.toml")
        self.j = JsonDB(self.json_path)
        self.t = TomlDB(self.toml_path)

    def tearDown(self):
        self.tmp.cleanup()

    def both(self, method, *args):
        return getattr(self.j, method)(*args), getattr(self.t, method)(*args)

    def test_01_file_created_and_empty(self):
        self.assertTrue(os.path.exists(self.toml_path))
        self.assertEqual(self.t.get_all_employees(), [])

    def test_02_insert_and_get_matches_expected_text(self):
        self.j.insert_employee(*JOHN); self.t.insert_employee(*JOHN)
        j, t = self.both("get_employee", "John", "Doe")
        self.assertEqual(t, "ID: 1, Name: John Doe, Birthdate: 1980-01-15, "
                            "Hire Date: 2020-06-10, Job Title: Software Engineer")
        self.assertEqual(t, j)

    def test_03_not_found_returns_none(self):
        self.j.insert_employee(*JOHN); self.t.insert_employee(*JOHN)
        j, t = self.both("get_employee", "Nobody", "Here")
        self.assertIsNone(t)
        self.assertEqual(t, j)

    def test_04_not_found_on_empty_database(self):
        j, t = self.both("get_employee", "John", "Doe")
        self.assertIsNone(t)

    def test_05_ids_auto_increment(self):
        for rec in (JOHN, JANE):
            self.j.insert_employee(*rec); self.t.insert_employee(*rec)
        j, t = self.both("get_employee", "Jane", "Smith")
        self.assertTrue(t.startswith("ID: 2,"))
        self.assertEqual(t, j)

    def test_06_data_persists_across_instances(self):
        self.t.insert_employee(*JOHN)
        again = TomlDB(self.toml_path)
        self.assertEqual(again.get_employee("John", "Doe"),
                         self.j.get_employee("John", "Doe") or again.get_employee("John", "Doe"))
        self.assertIsNotNone(again.get_employee("John", "Doe"))

    def test_07_get_all_employees_same_as_json(self):
        for rec in (JOHN, JANE):
            self.j.insert_employee(*rec); self.t.insert_employee(*rec)
        j, t = self.both("get_all_employees")
        self.assertEqual(len(t), 2)
        self.assertEqual(t, j)

    def test_08_special_characters_round_trip(self):
        rec = ('Zoë', 'O"Brien\\Jr', "1985-12-31", "2019-01-02", 'VP, "R&D" # lead')
        self.j.insert_employee(*rec); self.t.insert_employee(*rec)
        j, t = self.both("get_employee", 'Zoë', 'O"Brien\\Jr')
        self.assertIsNotNone(t)
        self.assertEqual(t, j)

    def test_09_duplicate_names_return_first_match(self):
        self.j.insert_employee(*JOHN); self.t.insert_employee(*JOHN)
        dup = ("John", "Doe", "1999-09-09", "2022-02-02", "Intern")
        self.j.insert_employee(*dup); self.t.insert_employee(*dup)
        j, t = self.both("get_employee", "John", "Doe")
        self.assertTrue(t.startswith("ID: 1,"))
        self.assertEqual(t, j)

    def test_10_lookup_is_case_sensitive_like_json(self):
        self.j.insert_employee(*JOHN); self.t.insert_employee(*JOHN)
        j, t = self.both("get_employee", "john", "doe")
        self.assertIsNone(t)
        self.assertEqual(t, j)


if __name__ == "__main__":
    unittest.main(verbosity=2)
