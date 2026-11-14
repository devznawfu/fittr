def test_weather_proxy_default(client):
    res = client.get("/api/weather")
    assert res.status_code == 200
    data = res.get_json()
    assert "temperature" in data
    assert "condition" in data
    assert "advice" in data

def test_weather_proxy_custom_coordinates(client):
    res = client.get("/api/weather?lat=37.7749&lon=-122.4194")
    assert res.status_code == 200
    data = res.get_json()
    assert "temperature" in data
    assert isinstance(data["temperature"], (int, float))

def test_weather_proxy_invalid_coordinates(client):
    res = client.get("/api/weather?lat=invalid&lon=invalid")
    assert res.status_code == 400

